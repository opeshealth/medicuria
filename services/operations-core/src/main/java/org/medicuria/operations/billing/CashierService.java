package org.medicuria.operations.billing;

import java.util.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.stereotype.Service;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.billing.BillingCore.Line;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Cashier shifts, payments, receipts, refunds/reversals and shift reconciliation.
 * Payments are idempotent on a stable business key (H03). A gateway tender is two-phase: the INITIATED row is committed
 * first, the provider is called outside any transaction, then the outcome is recorded; a timeout is UNKNOWN_PENDING_LOOKUP,
 * keeps the amount reserved (no second charge) and is resolved only by a provider status lookup.
 */
@Service
public class CashierService {
 private final BillingCore core;
 private final BillingService billing;
 private final ObjectProvider<PaymentGateway> gateways;
 public CashierService(BillingCore core,BillingService billing,ObjectProvider<PaymentGateway> gateways){
  this.core=core;this.billing=billing;this.gateways=gateways;
 }
 private PaymentGateway gateway(){return gateways.getIfAvailable(UnconfiguredPaymentGateway::new);}

 // ------------------------------------------------------------------ shifts
 /**
  * Opens the caller's own drawer in one configured currency with its opening float. Needs m19:cashier; one open drawer per cashier.
  * Cash can only be taken or paid out through an open drawer.
  */
 public Map<String,Object> openShift(Cmd c,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:cashier");
  Body b=Body.of(raw,"currency","openingFloatMinor");
  return core.command(c,BillingCore.fingerprint("shift.open","body",new TreeMap<>(raw)),()->{
   String cur=b.currency("currency");
   if(!Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.m19_currencies WHERE cell_id=? AND facility_id=? AND code=? AND status='ACTIVE')",Boolean.class,a.cell(),a.facility(),cur)))
    throw BillingException.notConfigured("currency_not_configured");
   UUID id=UUID.randomUUID();
   try{
    core.jdbc.update("INSERT INTO medicuria_operations.m19_shifts(cell_id,facility_id,shift_id,cashier_id,currency,opening_float_minor) VALUES(?,?,?,?,?,?)",
     a.cell(),a.facility(),id,a.actor(),cur,b.minor("openingFloatMinor"));
   }catch(DuplicateKeyException e){throw BillingException.conflict("shift_already_open");}
   core.event(c,"SHIFT",id,"OPENED",null,"OPEN",null,Map.of("currency",cur));
   return Map.of("shiftId",id.toString(),"status","OPEN","version",1);
  });
 }
 /** What the drawer of this shift should hold ({@link CashDrawer#expected}). */
 private long expectedCash(OperationWorkflow.Actor a,UUID shiftId,long opening){return CashDrawer.expected(core,a,shiftId,opening);}
 private UUID cashDrawer(OperationWorkflow.Actor a,Object currency){return CashDrawer.own(core,a,currency);}
 /**
  * The cashier who owns an OPEN drawer hands it over for close-out (V442). No cash moves in or out of a SUBMITTED drawer, so the expected cash the
  * approver counts against no longer changes. The cashier does not enter a count here: the cash is counted at close.
  */
 public Map<String,Object> submitShift(Cmd c,UUID shiftId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:cashier");
  Body b=Body.of(raw==null?Map.of():raw,"expectedVersion");
  return core.command(c,BillingCore.fingerprint("shift.submit","id",shiftId,"body",new TreeMap<>(raw==null?Map.of():raw)),()->{
   Map<String,Object> s;
   try{s=core.jdbc.queryForMap("SELECT * FROM medicuria_operations.m19_shifts WHERE cell_id=? AND facility_id=? AND shift_id=? FOR UPDATE",a.cell(),a.facility(),shiftId);}
   catch(EmptyResultDataAccessException e){throw BillingException.notFound("not_found");}
   if(b.optMinor("expectedVersion")!=null&&b.optMinor("expectedVersion")!=((Number)s.get("version")).longValue())throw BillingException.conflict("stale_version");
   if(!a.actor().equals(s.get("cashier_id")))throw BillingException.denied("not_shift_owner");
   if(!"OPEN".equals(s.get("status")))throw BillingException.conflict("invalid_state");
   long expected=expectedCash(a,shiftId,((Number)s.get("opening_float_minor")).longValue());
   core.jdbc.update("UPDATE medicuria_operations.m19_shifts SET status='SUBMITTED',submitted_by=?,submitted_at=clock_timestamp(),version=version+1 WHERE cell_id=? AND facility_id=? AND shift_id=?",
    a.actor(),a.cell(),a.facility(),shiftId);
   core.event(c,"SHIFT",shiftId,"SUBMITTED","OPEN","SUBMITTED","m19.shift.submitted",Map.of("expectedCashMinor",expected,"currency",s.get("currency").toString().trim()));
   return Map.of("shiftId",shiftId.toString(),"status","SUBMITTED","expectedCashMinor",expected,"version",((Number)s.get("version")).longValue()+1);
  });
 }
 /** The hospital setting shift_close_second_person: 1 = another person than the cashier counts and closes; 0 (ships) = the cashier may close the own shift. */
 private boolean secondPersonCloses(OperationWorkflow.Actor a){
  return org.medicuria.operations.FacilitySettings.number(core.jdbc,a.cell(),a.facility(),"M19","shift_close_second_person")==1;
 }
 /**
  * Counts the cash and closes the drawer (OPEN or SUBMITTED); a non-zero variance needs a recorded reason. A person with m19:shift_approve closes a
  * colleague's shift; the cashier closes the own shift while the hospital does not ask for a second person. The database stamps the rule in force
  * on the shift and checks it (V1326).
  */
 public Map<String,Object> closeShift(Cmd c,UUID shiftId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();
  if(!a.permissions().contains("m19:cashier"))a.require("m19:shift_approve");
  Body b=Body.of(raw,"countedCashMinor","varianceReason","expectedVersion");
  return core.command(c,BillingCore.fingerprint("shift.close","id",shiftId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> s;
   try{s=core.jdbc.queryForMap("SELECT * FROM medicuria_operations.m19_shifts WHERE cell_id=? AND facility_id=? AND shift_id=? FOR UPDATE",a.cell(),a.facility(),shiftId);}
   catch(EmptyResultDataAccessException e){throw BillingException.notFound("not_found");}
   if(b.optMinor("expectedVersion")!=null&&b.optMinor("expectedVersion")!=((Number)s.get("version")).longValue())throw BillingException.conflict("stale_version");
   String from=(String)s.get("status");
   if(!"OPEN".equals(from)&&!"SUBMITTED".equals(from))throw BillingException.conflict("invalid_state");
   boolean mine=a.actor().equals(s.get("cashier_id"));
   if(!mine)a.require("m19:shift_approve");
   else if(secondPersonCloses(a))throw BillingException.denied("shift_close_needs_second_person");
   long expected=expectedCash(a,shiftId,((Number)s.get("opening_float_minor")).longValue()),counted=b.minor("countedCashMinor"),variance=counted-expected;
   String reason=b.optText("varianceReason",240);
   if(variance!=0&&reason==null)throw BillingException.conflict("variance_reason_required");
   core.jdbc.update("UPDATE medicuria_operations.m19_shifts SET status='CLOSED',counted_cash_minor=?,expected_cash_minor=?,variance_minor=?,variance_reason=?,closed_by=?,closed_at=clock_timestamp(),version=version+1 WHERE cell_id=? AND facility_id=? AND shift_id=?",
    counted,expected,variance,variance==0?null:reason,a.actor(),a.cell(),a.facility(),shiftId);
   core.event(c,"SHIFT",shiftId,"CLOSED",from,"CLOSED","m19.shift.closed",Map.of("expectedCashMinor",expected,"countedCashMinor",counted,"varianceMinor",variance,"closedByCashier",mine));
   return Map.of("shiftId",shiftId.toString(),"status","CLOSED","expectedCashMinor",expected,"countedCashMinor",counted,"varianceMinor",variance);
  });
 }
 /**
  * What a shift not closed yet has received, per way of paying, with the number of receipts: confirmed payments and folio deposits. Cash names its
  * drawer; other money names none, so it is the shift owner's own takings in the drawer's currency between opening and hand-over.
  */
 private Map<UUID,List<Map<String,Object>>> taken(OperationWorkflow.Actor a,List<String> shifts){
  Map<UUID,List<Map<String,Object>>> out=new HashMap<>();
  if(shifts.isEmpty())return out;
  for(Map<String,Object> r:core.jdbc.queryForList("SELECT s.shift_id,x.tender_code,sum(x.amount_minor) AS amount,count(*) AS receipts FROM medicuria_operations.m19_shifts s JOIN LATERAL ("+
    "SELECT p.tender_code,p.amount_minor FROM medicuria_operations.m19_payments p WHERE p.cell_id=s.cell_id AND p.facility_id=s.facility_id AND p.status='CONFIRMED' AND p.currency=s.currency "+
    "AND (p.shift_id=s.shift_id OR (p.shift_id IS NULL AND p.created_by=s.cashier_id AND p.created_at>=s.opened_at AND (s.submitted_at IS NULL OR p.created_at<s.submitted_at))) "+ARRIVED_PAYMENT+
    "UNION ALL SELECT d.tender_code,d.amount_minor FROM medicuria_operations.m19_folio_deposits d WHERE d.cell_id=s.cell_id AND d.facility_id=s.facility_id AND d.currency=s.currency "+
    "AND (d.shift_id=s.shift_id OR (d.shift_id IS NULL AND d.received_by=s.cashier_id AND d.issued_at>=s.opened_at AND (s.submitted_at IS NULL OR d.issued_at<s.submitted_at))) "+ARRIVED_DEPOSIT+") x ON true "+
    "WHERE s.cell_id=? AND s.facility_id=? AND s.shift_id=ANY(?::uuid[]) GROUP BY s.shift_id,x.tender_code ORDER BY s.shift_id,x.tender_code",
    a.cell(),a.facility(),shifts.toArray(String[]::new)))
   out.computeIfAbsent((UUID)r.get("shift_id"),k->new ArrayList<>()).add(r);
  return out;
 }
/** m19:read reads every shift; m19:closings_read (director overview, drawing 12-director) reads closed shifts only. */
 static void requireShiftRead(OperationWorkflow.Actor a,String status){
  if(a.permissions().contains("m19:read"))return;
  if(a.permissions().contains("m19:closings_read")&&"CLOSED".equals(status))return;
  throw new org.medicuria.operations.domain.WorkflowViolation("capability_denied");
 }
 /** The most closings one period may hold. Above it the period is refused, never cut: a total of a cut list would be wrong. */
 static final int PERIOD_SHIFTS=5000;
 /** Cash that passed through one drawer (alias s), each sum over the same records as {@link CashDrawer#expected}: opening + received - paid out - moved = expected. */
 private static String drawerSum(String amount,String table,String more){
  return "(SELECT COALESCE(sum("+amount+"),0) FROM medicuria_operations."+table+" x WHERE x.cell_id=s.cell_id AND x.facility_id=s.facility_id AND x.shift_id=s.shift_id"+more+")";
 }
 private static final String CASH_ONLY=" AND EXISTS(SELECT 1 FROM medicuria_operations.m19_tender_types t WHERE t.cell_id=p.cell_id AND t.facility_id=p.facility_id AND t.code=p.tender_code AND t.kind='CASH')",
  RECEIVED=drawerSum("x.amount_minor","m19_payments"," AND x.status='CONFIRMED'"+CASH_ONLY.replace("p.","x.")),DEPOSITS=drawerSum("x.amount_minor","m19_folio_deposits",""),
  REFUNDS=drawerSum("x.amount_minor","m19_refunds"," AND x.status='SETTLED' AND x.currency=s.currency AND EXISTS(SELECT 1 FROM medicuria_operations.m19_payments p WHERE p.cell_id=x.cell_id AND p.facility_id=x.facility_id AND p.payment_id=x.payment_id"+CASH_ONLY+")"),
  DEPOSIT_REFUNDS=drawerSum("x.amount_minor","m19_deposit_refunds"," AND x.status='SETTLED'"),BILLS=drawerSum("x.net_minor+x.tax_minor","m19_expenses"," AND x.status='PAID'"),
  MOVED=drawerSum("x.amount_minor","m19_treasury_transfers",""),TO_BANK=drawerSum("x.amount_minor","m19_treasury_transfers"," AND x.kind='BANK_DEPOSIT'");
 /** The last 100 shifts, with the shift number, what the drawer should hold now and what this person may do with each row. Reads only. */
 public List<Map<String,Object>> shifts(OperationWorkflow.Actor a,String status){return shifts(a,status,null,null);}
 /**
  * With {@code from} or {@code to} (hospital days, both included): every shift closed in that period instead of the last 100. Only for status CLOSED,
  * because a shift still open has no closing day.
  */
 public List<Map<String,Object>> shifts(OperationWorkflow.Actor a,String status,String from,String to){
  requireShiftRead(a,status);
  // The time zone may come from another service: read before the transaction.
  LedgerSpan span=billing.span(a,from,to);String zone=billing.zone(a).getId();
  boolean period=span.from()!=null||span.until()!=null;
  if(period&&!"CLOSED".equals(status))throw BillingException.bad("period_needs_closed_shifts");
  return core.scoped(a,()->{
   List<Map<String,Object>> rows=core.jdbc.queryForList("SELECT shift_id AS \"shiftId\",cashier_id AS \"cashierId\",currency,opening_float_minor AS \"openingFloatMinor\",status,opened_at AS \"openedAt\","+
    "counted_cash_minor AS \"countedCashMinor\",expected_cash_minor AS \"expectedCashMinor\",variance_minor AS \"varianceMinor\",variance_reason AS \"varianceReason\",closed_at AS \"closedAt\","+
    "submitted_at AS \"submittedAt\",closed_by AS \"closedBy\",version,"+
    // The drawn shift number (SH-0119): the shift's place in the hospital's own sequence. Shifts are never deleted and never re-opened.
    "'SH-'||lpad(s.shift_no::text,greatest(4,length(s.shift_no::text)),'0') AS \"shiftNumber\","+
    // Cash paid out of this drawer: refunds settled on the shift (the director's "Paid out" per closing).
    "(SELECT COALESCE(sum(f.amount_minor),0) FROM medicuria_operations.m19_refunds f WHERE f.cell_id=s.cell_id AND f.facility_id=s.facility_id AND f.shift_id=s.shift_id AND f.status='SETTLED') AS \"paidOutMinor\","+
    // The drawer's day in full (drawing 12, daily closing): cash in, cash paid out (refunds, deposits given back, supplier bills) and cash handed on.
    RECEIVED+"+"+DEPOSITS+" AS \"cashReceivedMinor\","+DEPOSITS+" AS \"cashDepositsMinor\","+REFUNDS+"+"+DEPOSIT_REFUNDS+"+"+BILLS+" AS \"cashPaidOutMinor\","+
    REFUNDS+"+"+DEPOSIT_REFUNDS+" AS \"cashRefundsMinor\","+BILLS+" AS \"cashBillsMinor\","+MOVED+" AS \"cashMovedMinor\","+TO_BANK+" AS \"cashToBankMinor\","+
    // The counted cash of the closed shift that was carried to the bank afterwards (V1880: once per shift); null while it was not.
    "(SELECT t.amount_minor FROM medicuria_operations.m19_treasury_transfers t WHERE t.cell_id=s.cell_id AND t.facility_id=s.facility_id AND t.banked_shift_id=s.shift_id) AS \"bankedMinor\","+
    // The hospital's own day, so a drawer closed after midnight UTC is not counted on the day before.
    "(s.closed_at AT TIME ZONE ?::text)::date::text AS \"closingDay\" "+
    "FROM (SELECT n.*,row_number() OVER(ORDER BY n.opened_at,n.shift_id) AS shift_no FROM medicuria_operations.m19_shifts n WHERE n.cell_id=? AND n.facility_id=?) s "+
    "WHERE (?::text IS NULL OR s.status=?) AND (?::timestamptz IS NULL OR s.closed_at>=?::timestamptz) AND (?::timestamptz IS NULL OR s.closed_at<?::timestamptz) "+
    "ORDER BY "+(period?"s.closed_at":"s.opened_at")+" DESC LIMIT ?",zone,a.cell(),a.facility(),status,status,span.from(),span.from(),span.until(),span.until(),period?PERIOD_SHIFTS+1:100);
   if(rows.size()>PERIOD_SHIFTS)throw BillingException.conflict("period_too_long");
   Map<UUID,List<Map<String,Object>>> taken=taken(a,rows.stream().filter(r->!"CLOSED".equals(r.get("status"))).map(r->r.get("shiftId").toString()).toList());
   boolean second=secondPersonCloses(a),banker=MoneyHands.may(core,a,MoneyHands.BANKING);
   List<Map<String,Object>> out=new ArrayList<>();
   for(Map<String,Object> r:rows){
    Map<String,Object> m=new LinkedHashMap<>(r);
    String st=(String)r.get("status");
    if(!"CLOSED".equals(st)){
     m.put("expectedCashMinor",expectedCash(a,(UUID)r.get("shiftId"),((Number)r.get("openingFloatMinor")).longValue()));
     List<Map<String,Object>> by=taken.getOrDefault((UUID)r.get("shiftId"),List.of());
     m.put("takenByTender",by.stream().map(x->Map.of("tenderCode",x.get("tender_code"),"amountMinor",((Number)x.get("amount")).longValue())).toList());
     m.put("receiptsCount",by.stream().mapToLong(x->((Number)x.get("receipts")).longValue()).sum());
    }
    // What this person may do with the row, so the screen offers only the step the service will accept: the owner hands the drawer over,
    // a different person with the approval grant counts it and closes it, or the owner when the hospital asks for no second person.
    boolean mine=a.actor().equals(r.get("cashierId"));
    m.put("mine",mine);
    m.put("canSubmit",mine&&"OPEN".equals(st)&&a.permissions().contains("m19:cashier"));
    m.put("canClose",!"CLOSED".equals(st)&&(mine?!second:a.permissions().contains("m19:shift_approve")));
    // Banking the counted cash of a closed shift: a person whose job the hospital picked (cash_banking_by), the cashier of the shift or a
    // person who approves shifts, once. The reason a closed button shows is said (LedgerReportService.transferMoney checks it again).
    if("CLOSED".equals(st)){
     String closed=r.get("bankedMinor")!=null?"ALREADY_BANKED":r.get("countedCashMinor")==null||((Number)r.get("countedCashMinor")).longValue()<=0?"NOTHING_COUNTED"
      :!banker?"NOT_PICKED":!mine&&!a.permissions().contains("m19:shift_approve")?"OTHER_CASHIER":null;
     m.put("canBank",closed==null);m.put("bankClosedReason",closed);
    }
    out.add(m);
   }
   return out;
  });
 }

 // ------------------------------------------------------------------ payments
 private record Phase1(UUID paymentId,boolean callGateway,PaymentGateway.ChargeRequest request){}
 /**
  * Takes one payment on an ISSUED invoice. Needs m19:cashier. Refuses more than the balance still owed (payments in progress count), a tender
  * that is not configured, cash without an open drawer, and a transaction number already used. Writes the payment and its audit; a
  * confirmed one also writes the receipt, the journal and the outbox event.
  */
 public Map<String,Object> pay(Cmd c,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:cashier");
  Body b=Body.of(raw,"invoiceId","tenderCode","amountMinor","businessKey","externalRef","receivedMinor");
  UUID invoiceId=b.uuid("invoiceId");String tender=b.code("tenderCode");long amount=b.minor("amountMinor");
  String key=b.text("businessKey",120);String ext=b.optText("externalRef",120);Long received=b.optMinor("receivedMinor");
  if(amount<=0)throw BillingException.bad("invalid_amountMinor");
  Phase1 p1=core.scoped(a,()->{
   Map<String,Object> inv=billing.lockInvoice(a,invoiceId);
   Map<String,Object> existing=one("SELECT * FROM medicuria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND business_key=?",a,key);
   if(existing!=null){
    if(!invoiceId.equals(existing.get("invoice_id"))||!tender.equals(existing.get("tender_code"))||((Number)existing.get("amount_minor")).longValue()!=amount)
     throw BillingException.conflict("idempotency_collision");
    return new Phase1((UUID)existing.get("payment_id"),false,null);   // a repeat never reaches the provider again
   }
   if(!"ISSUED".equals(inv.get("status")))throw BillingException.conflict("invoice_not_issued");
   Map<String,Object> t=one("SELECT * FROM medicuria_operations.m19_tender_types WHERE cell_id=? AND facility_id=? AND code=? AND status='ACTIVE'",a,tender);
   if(t==null)throw BillingException.notConfigured("tender_not_configured");
   if(!Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.m19_ledger_accounts WHERE cell_id=? AND facility_id=? AND code=? AND status='ACTIVE')",Boolean.class,a.cell(),a.facility(),t.get("ledger_account_code"))))
    throw BillingException.notConfigured("ledger_account_not_active");
   long due=((Number)inv.get("total_minor")).longValue()-((Number)inv.get("paid_minor")).longValue()-((Number)inv.get("payer_allocated_minor")).longValue()-((Number)inv.get("credited_minor")).longValue()-billing.pending(a,invoiceId);
   if(amount>due)throw BillingException.conflict("amount_exceeds_balance");
   String kind=(String)t.get("kind");boolean gw=Boolean.TRUE.equals(t.get("requires_gateway"));
   UUID shift=null;
   if("CASH".equals(kind)){
    shift=cashDrawer(a,inv.get("currency"));
    if(received==null||received<amount)throw BillingException.bad("invalid_receivedMinor");
   }else{
    if(received!=null)throw BillingException.bad("invalid_receivedMinor");
    if(ext==null&&!gw)throw BillingException.bad("invalid_externalRef");
   }
   if(gw&&!gateway().configured())throw BillingException.notConfigured("gateway_not_configured");
   core.transactionNumberFree(a,tender,ext);
   UUID id=UUID.randomUUID();
   try{
    core.jdbc.update("INSERT INTO medicuria_operations.m19_payments(cell_id,facility_id,payment_id,invoice_id,shift_id,tender_code,amount_minor,currency,received_minor,business_key,external_ref,status,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,'INITIATED',?)",
     a.cell(),a.facility(),id,invoiceId,shift,tender,amount,inv.get("currency"),received,key,ext,a.actor());
   }catch(DuplicateKeyException e){throw BillingException.conflict("idempotency_collision");}
   core.event(c,"PAYMENT",id,"INITIATED",null,"INITIATED",null,Map.of("invoiceId",invoiceId.toString(),"amountMinor",amount,"tender",tender));
   if(gw)billing.clearance.recalculateInvoice(c,invoiceId);
   // The provider is called only after this transaction has committed: a lost answer then leaves a stored payment to look up, never an unknown charge.
   if(gw)return new Phase1(id,true,new PaymentGateway.ChargeRequest(key,tender,amount,inv.get("currency").toString(),ext));
   confirm(c,id,null);
   return new Phase1(id,false,null);
  });
  if(p1.callGateway()){
   PaymentGateway.Result r;
   try{r=gateway().charge(p1.request());}
   catch(RuntimeException e){r=new PaymentGateway.Result(PaymentGateway.Outcome.ERROR,null,null,"gateway_exception");}
   final PaymentGateway.Result result=r;
   core.scoped(a,()->{record(c,p1.paymentId(),"CHARGE",result,p1.request().amountMinor());return 0;});
  }
  return payment(a,p1.paymentId());
 }
 /**
  * Split tender: one invoice paid with 2 to 4 tenders in one cashier intent. Each part is an ordinary {@link #pay} with its own business key
  * derived from the intent's business key ({@code <businessKey>#1}, {@code #2}, ...), so a retry of the same intent never takes a part twice and a
  * part already recorded is returned as it is. The sum of the parts is checked against the patient balance before any part is taken; each part
  * is then checked again by {@link #pay}. A part that fails (for example a declined card) does not undo a part already confirmed: the answer
  * lists every part with its own status and the cashier collects the rest as a new intent.
  */
 public Map<String,Object> payBatch(Cmd c,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:cashier");
  Body b=Body.of(raw,"invoiceId","businessKey","legs");
  UUID invoiceId=b.uuid("invoiceId");String key=b.text("businessKey",100);
  if(!(raw.get("legs") instanceof List<?> legs)||legs.size()<2||legs.size()>4)throw BillingException.bad("invalid_legs");
  List<Map<String,Object>> parts=new ArrayList<>();long sum=0;
  for(Object o:legs){
   if(!(o instanceof Map<?,?> m))throw BillingException.bad("invalid_legs");
   Map<String,Object> leg=new LinkedHashMap<>();
   for(Map.Entry<?,?> e:m.entrySet()){if(!(e.getKey() instanceof String k))throw BillingException.bad("invalid_legs");leg.put(k,e.getValue());}
   Body lb=Body.of(leg,"tenderCode","amountMinor","externalRef","receivedMinor");
   lb.code("tenderCode");long amt=lb.minor("amountMinor");
   if(amt<=0)throw BillingException.bad("invalid_amountMinor");
   try{sum=Math.addExact(sum,amt);}catch(ArithmeticException e){throw BillingException.bad("invalid_amountMinor");}
   parts.add(leg);
  }
  final long total=sum;
  core.scoped(a,()->{
   Map<String,Object> inv=billing.lockInvoice(a,invoiceId);
   long recorded=0;
   for(int n=1;n<=parts.size();n++)recorded+=core.jdbc.queryForObject("SELECT COALESCE(sum(amount_minor),0) FROM medicuria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND business_key=? AND status IN('INITIATED','UNKNOWN_PENDING_LOOKUP','CONFIRMED')",
    Long.class,a.cell(),a.facility(),key+"#"+n);
   long due=((Number)inv.get("total_minor")).longValue()-((Number)inv.get("paid_minor")).longValue()-((Number)inv.get("payer_allocated_minor")).longValue()-((Number)inv.get("credited_minor")).longValue()-billing.pending(a,invoiceId);
   // Parts of this intent already recorded are inside paid/pending: only a first attempt has to fit in the balance as a whole.
   if(recorded==0&&total>due)throw BillingException.conflict("amount_exceeds_balance");
   // A transaction number already used, on an earlier receipt or twice in this list, is refused before any part is taken. Parts this intent
   // recorded earlier keep their number. The numbers are asked in one fixed order, so two cashiers never wait for each other.
   TreeSet<String> numbers=new TreeSet<>();
   for(int n=1;n<=parts.size();n++){
    Body lb=Body.of(parts.get(n-1),"tenderCode","amountMinor","externalRef","receivedMinor");
    String tender=lb.code("tenderCode"),ext=lb.optText("externalRef",120);
    if(ext==null||one("SELECT 1 FROM medicuria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND business_key=?",a,key+"#"+n)!=null)continue;
    if(!numbers.add(tender+"|"+ext.replaceAll("\\s+","").toUpperCase(Locale.ROOT))&&numbered(a,tender))throw BillingException.conflict("external_ref_reused");
   }
   for(String t:numbers)core.transactionNumberFree(a,t.substring(0,t.indexOf('|')),t.substring(t.indexOf('|')+1));
   return 0;
  });
  List<Map<String,Object>> results=new ArrayList<>();String stopped=null;
  for(int i=0;i<parts.size();i++){
   Map<String,Object> leg=new LinkedHashMap<>(parts.get(i));
   leg.put("invoiceId",invoiceId.toString());leg.put("businessKey",key+"#"+(i+1));
   if(stopped==null){
    UUID partCommand=UUID.nameUUIDFromBytes((c.id()+"#"+(i+1)).getBytes(java.nio.charset.StandardCharsets.UTF_8));
    try{results.add(pay(new Cmd(a,partCommand),leg));continue;}
    catch(BillingException e){
     if(i==0)throw e;                      // nothing was taken: the cashier sees the plain refusal
     stopped=e.getMessage();
    }
   }
   // After a refused part the remaining parts are not attempted, so the cashier never takes more than the plan they confirmed.
   Map<String,Object> failed=new LinkedHashMap<>();
   failed.put("tenderCode",leg.get("tenderCode"));failed.put("amountMinor",leg.get("amountMinor"));failed.put("status","NOT_TAKEN");
   failed.put("failureCode",results.size()==i?stopped:"previous_part_refused");
   results.add(failed);
  }
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("invoiceId",invoiceId.toString());out.put("legs",results);out.put("primary",results.getFirst());
  out.put("complete",results.stream().allMatch(r->"CONFIRMED".equals(r.get("status"))));
  return out;
 }
 /**
  * One payment of a patient over several bills (V1860): one amount, one way of paying, one group. Needs m19:cashier. In ONE transaction the service
  * writes one payment per bill, each as {@link #pay} writes it (its own receipt row, journal, audit and outbox event, so the laboratory, the pharmacy
  * and imaging see their own bill paid exactly as before), and all of them carry the group. The amount fills the bills in the order they are sent;
  * a part payment leaves the last bill it reaches partly paid and the bills after it untouched. Cash: {@code receivedMinor} is what the patient gave
  * for the whole payment, and the change stands once, on the group. A way of paying confirmed by an operator's own system is refused here: its
  * answer can be late for one bill and not for another, so it is taken bill by bill. Everything is refused, and nothing is taken, when one bill is
  * not issued, belongs to another patient or currency, or when the amount is more than the bills still owe.
  * Idempotent on {@code businessKey}: a repeat returns the group as it was recorded and takes nothing again; the same key with another request is
  * refused. Refunds and cancellations stay per bill ({@link #requestRefund}).
  */
 public Map<String,Object> payBills(Cmd c,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:cashier");
  Body b=Body.of(raw,"invoiceIds","tenderCode","amountMinor","businessKey","externalRef","receivedMinor");
  List<UUID> invoices=b.uuids("invoiceIds",MAX_BILLS);String tender=b.code("tenderCode");long amount=b.minor("amountMinor");
  String key=b.text("businessKey",100);String ext=b.optText("externalRef",120);Long received=b.optMinor("receivedMinor");
  if(amount<=0)throw BillingException.bad("invalid_amountMinor");
  if(((List<?>)raw.get("invoiceIds")).size()!=invoices.size())throw BillingException.bad("invalid_invoiceIds");   // a bill named twice
  String hash=BillingCore.fingerprint("payment.bills","invoices",invoices,"tender",tender,"amount",amount,"received",received,"ext",ext);
  UUID group=core.scoped(a,()->{
   // The bills are locked in one fixed order, so two cashiers on the same patient take turns and never wait for each other.
   Map<UUID,Map<String,Object>> bills=new HashMap<>();
   for(UUID id:new TreeSet<>(invoices))bills.put(id,billing.lockInvoice(a,id));
   Map<String,Object> existing=one("SELECT group_id,request_hash FROM medicuria_operations.m19_payment_groups WHERE cell_id=? AND facility_id=? AND business_key=?",a,key);
   if(existing!=null){
    if(!hash.equals(String.valueOf(existing.get("request_hash")).trim()))throw BillingException.conflict("idempotency_collision");
    return (UUID)existing.get("group_id");   // a repeat takes nothing again
   }
   Object currency=bills.get(invoices.getFirst()).get("currency");UUID patient=null;
   for(UUID id:invoices){
    Map<String,Object> inv=bills.get(id);
    if(!"ISSUED".equals(inv.get("status")))throw BillingException.conflict("invoice_not_issued");
    if(!currency.equals(inv.get("currency")))throw BillingException.conflict("bills_in_several_currencies");
    UUID of=core.jdbc.queryForObject("SELECT patient_ref FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND account_id=?",UUID.class,a.cell(),a.facility(),inv.get("account_id"));
    if(patient==null)patient=of;else if(!patient.equals(of))throw BillingException.conflict("bills_of_several_patients");
   }
   Map<String,Object> t=one("SELECT * FROM medicuria_operations.m19_tender_types WHERE cell_id=? AND facility_id=? AND code=? AND status='ACTIVE'",a,tender);
   if(t==null)throw BillingException.notConfigured("tender_not_configured");
   if(!Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.m19_ledger_accounts WHERE cell_id=? AND facility_id=? AND code=? AND status='ACTIVE')",Boolean.class,a.cell(),a.facility(),t.get("ledger_account_code"))))
    throw BillingException.notConfigured("ledger_account_not_active");
   if(Boolean.TRUE.equals(t.get("requires_gateway")))throw BillingException.conflict("tender_taken_bill_by_bill");
   UUID shift=null;
   if("CASH".equals(t.get("kind"))){
    shift=cashDrawer(a,currency);
    if(received==null||received<amount)throw BillingException.bad("invalid_receivedMinor");
   }else{
    if(received!=null)throw BillingException.bad("invalid_receivedMinor");
    if(ext==null)throw BillingException.bad("invalid_externalRef");
   }
   // What each bill takes, in the order sent. A bill the amount does not reach is left as it is.
   List<UUID> paidBills=new ArrayList<>();List<Long> takes=new ArrayList<>();long left=amount;
   for(UUID id:invoices){
    if(left==0)break;
    Map<String,Object> inv=bills.get(id);
    long due=((Number)inv.get("total_minor")).longValue()-((Number)inv.get("paid_minor")).longValue()-((Number)inv.get("payer_allocated_minor")).longValue()-((Number)inv.get("credited_minor")).longValue()-billing.pending(a,id);
    long take=Math.min(Math.max(due,0),left);
    if(take>0){paidBills.add(id);takes.add(take);left-=take;}
   }
   if(left>0)throw BillingException.conflict("amount_exceeds_balance");
   core.transactionNumberFree(a,tender,ext);
   UUID id=UUID.randomUUID();
   try{
    core.jdbc.update("INSERT INTO medicuria_operations.m19_payment_groups(cell_id,facility_id,group_id,business_key,request_hash,patient_ref,currency,tender_code,amount_minor,received_minor,external_ref,shift_id,bill_count,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
     a.cell(),a.facility(),id,key,hash,patient,currency,tender,amount,received,ext,shift,paidBills.size(),a.actor());
   }catch(DuplicateKeyException e){throw BillingException.conflict("idempotency_collision");}
   for(int n=0;n<paidBills.size();n++){
    UUID invoiceId=paidBills.get(n),payment=UUID.randomUUID();long take=takes.get(n);
    // Cash: every bill receives exactly its amount and the last one the rest, so the change of the whole payment stands once (as on the group).
    Long got=received==null?null:Long.valueOf(n==paidBills.size()-1?received-(amount-take):take);
    Cmd part=new Cmd(a,UUID.nameUUIDFromBytes((c.id()+"#"+(n+1)).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
    try{
     core.jdbc.update("INSERT INTO medicuria_operations.m19_payments(cell_id,facility_id,payment_id,invoice_id,shift_id,tender_code,amount_minor,currency,received_minor,business_key,external_ref,status,created_by,group_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,'INITIATED',?,?)",
      a.cell(),a.facility(),payment,invoiceId,shift,tender,take,currency,got,key+"#"+(n+1),ext,a.actor(),id);
    }catch(DuplicateKeyException e){throw BillingException.conflict("idempotency_collision");}
    core.event(part,"PAYMENT",payment,"INITIATED",null,"INITIATED",null,Map.of("invoiceId",invoiceId.toString(),"amountMinor",take,"tender",tender,"groupId",id.toString()));
    confirm(part,payment,null);
   }
   core.event(c,"PAYMENT_GROUP",id,"TAKEN",null,"TAKEN",null,Map.of("amountMinor",amount,"tender",tender,"bills",paidBills.size(),"patientRef",patient.toString()));
   return id;
  });
  return core.scoped(a,()->paidBills(a,group));
 }
 /** The most bills one payment may cover; the database holds the same limit (V1860). */
 static final int MAX_BILLS=20;
 /** One payment over several bills as it was recorded: the group, its number (the first receipt of the group) and the payment of each bill, in receipt order. */
 Map<String,Object> paidBills(OperationWorkflow.Actor a,UUID group){
  List<Map<String,Object>> g=core.jdbc.queryForList("SELECT group_id AS \"groupId\",patient_ref AS \"patientRef\",currency,tender_code AS \"tenderCode\",amount_minor AS \"amountMinor\",received_minor AS \"receivedMinor\","+
   "received_minor-amount_minor AS \"changeMinor\",external_ref AS \"externalRef\",shift_id AS \"shiftId\",created_by AS \"createdBy\",created_at AS \"createdAt\" "+
   "FROM medicuria_operations.m19_payment_groups WHERE cell_id=? AND facility_id=? AND group_id=?",a.cell(),a.facility(),group);
  if(g.isEmpty())throw BillingException.notFound("not_found");
  List<Map<String,Object>> payments=core.jdbc.queryForList(PAYMENT_SQL+"WHERE p.cell_id=? AND p.facility_id=? AND p.group_id=? ORDER BY p.receipt_number",a.cell(),a.facility(),group);
  Map<String,Object> out=new LinkedHashMap<>(g.getFirst());
  out.put("receiptNumber",payments.getFirst().get("receiptNumber"));out.put("primaryPaymentId",String.valueOf(payments.getFirst().get("paymentId")));
  out.put("balanceAfterMinor",core.jdbc.queryForObject("SELECT COALESCE(sum(r.balance_after_minor),0)::bigint FROM medicuria_operations.m19_receipts r JOIN medicuria_operations.m19_payments p "+
   "ON p.cell_id=r.cell_id AND p.facility_id=r.facility_id AND p.payment_id=r.payment_id WHERE p.cell_id=? AND p.facility_id=? AND p.group_id=?",Long.class,a.cell(),a.facility(),group));
  out.put("payments",payments);out.put("status","CONFIRMED");
  return out;
 }
 /** True for a tender whose transaction number belongs to one receipt (V1320); a provider-confirmed tender carries the payer's phone number instead. */
 private boolean numbered(OperationWorkflow.Actor a,String tender){
  return one("SELECT 1 FROM medicuria_operations.m19_tender_types WHERE cell_id=? AND facility_id=? AND code=? AND kind IN('MOBILE_MONEY','CARD','BANK_TRANSFER') AND NOT requires_gateway",a,tender)!=null;
 }
 /** Resolve an INITIATED / UNKNOWN_PENDING_LOOKUP payment by asking the provider; never creates a new charge. */
 public Map<String,Object> lookup(Cmd c,UUID paymentId){
  OperationWorkflow.Actor a=c.actor();a.require("m19:cashier");
  Map<String,Object> p=core.scoped(a,()->{
   Map<String,Object> r=one("SELECT * FROM medicuria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND payment_id=?",a,paymentId);
   if(r==null)throw BillingException.notFound("not_found");
   return r;
  });
  String st=(String)p.get("status");
  if(!st.equals("INITIATED")&&!st.equals("UNKNOWN_PENDING_LOOKUP"))return payment(a,paymentId);
  if(!gateway().configured())throw BillingException.notConfigured("gateway_not_configured");
  PaymentGateway.Result r;
  try{r=gateway().lookup((String)p.get("business_key"));}
  catch(RuntimeException e){r=new PaymentGateway.Result(PaymentGateway.Outcome.ERROR,null,null,"gateway_exception");}
  final PaymentGateway.Result result=r;
  core.scoped(a,()->{record(c,paymentId,"LOOKUP",result,((Number)p.get("amount_minor")).longValue());return 0;});
  return payment(a,paymentId);
 }
 /** Records the provider outcome in its own transaction (attempt evidence + state change + audit/outbox). */
 private void record(Cmd c,UUID paymentId,String kind,PaymentGateway.Result r,long expectedAmount){
  OperationWorkflow.Actor a=c.actor();
  Map<String,Object> p=core.jdbc.queryForMap("SELECT * FROM medicuria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND payment_id=? FOR UPDATE",a.cell(),a.facility(),paymentId);
  billing.lockInvoice(a,(UUID)p.get("invoice_id"));
  String st=(String)p.get("status");
  if(!st.equals("INITIATED")&&!st.equals("UNKNOWN_PENDING_LOOKUP"))return;   // resolved concurrently
  PaymentGateway.Outcome o=r.outcome();String detail=r.detailCode();
  if(o==PaymentGateway.Outcome.CONFIRMED&&(r.confirmedAmountMinor()==null||r.confirmedAmountMinor()!=expectedAmount)){
   o=PaymentGateway.Outcome.ERROR;detail="amount_mismatch";    // never auto-confirm an amount the provider did not confirm
  }
  core.jdbc.update("INSERT INTO medicuria_operations.m19_gateway_attempts(cell_id,facility_id,attempt_id,payment_id,kind,outcome,gateway_ref,detail_code,actor_id) VALUES(?,?,?,?,?,?,?,?,?)",
   a.cell(),a.facility(),UUID.randomUUID(),paymentId,kind,o.name(),r.gatewayRef(),detail,a.actor());
  // NOT_FOUND may only be replication lag: failing it frees the amount for a second charge while the first can still surface.
  if(o==PaymentGateway.Outcome.NOT_FOUND&&!notFoundIsFinal(kind,p))o=PaymentGateway.Outcome.ERROR;
  switch(o){
   case CONFIRMED->confirm(c,paymentId,r.gatewayRef());
   case DECLINED,NOT_FOUND->{
    core.jdbc.update("UPDATE medicuria_operations.m19_payments SET status='FAILED',failure_code=?,resolved_by=?,resolved_at=clock_timestamp(),version=version+1 WHERE cell_id=? AND facility_id=? AND payment_id=?",
     detail==null?o.name().toLowerCase(Locale.ROOT):detail,a.actor(),a.cell(),a.facility(),paymentId);
    core.event(c,"PAYMENT",paymentId,"FAILED",st,"FAILED","m19.payment.failed",Map.of("invoiceId",p.get("invoice_id").toString()));
   }
   default->{
    if(st.equals("INITIATED")){
     core.jdbc.update("UPDATE medicuria_operations.m19_payments SET status='UNKNOWN_PENDING_LOOKUP',version=version+1 WHERE cell_id=? AND facility_id=? AND payment_id=?",a.cell(),a.facility(),paymentId);
     core.event(c,"PAYMENT",paymentId,"UNKNOWN_PENDING_LOOKUP","INITIATED","UNKNOWN_PENDING_LOOKUP",null,Map.of("invoiceId",p.get("invoice_id").toString()));
    }
   }
  }
  billing.clearance.recalculateInvoice(c,(UUID)p.get("invoice_id"));
 }
 /** "Not found" from the provider ends a payment only on a later lookup and after the provider's own waiting time; before that it may still arrive. */
 private boolean notFoundIsFinal(String kind,Map<String,Object> p){
  var window=gateway().notFoundFinalAfter();
  if(window==null||!"LOOKUP".equals(kind))return false;
  return !((java.sql.Timestamp)p.get("created_at")).toInstant().plus(window).isAfter(java.time.Instant.now());
 }
 /** INITIATED/UNKNOWN -> CONFIRMED: receipt number, balanced journal, receipt row, invoice totals, audit/outbox, settlement check. */
 private void confirm(Cmd c,UUID paymentId,String gatewayRef){
  OperationWorkflow.Actor a=c.actor();
  Map<String,Object> p=core.jdbc.queryForMap("SELECT * FROM medicuria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND payment_id=? FOR UPDATE",a.cell(),a.facility(),paymentId);
  UUID invoiceId=(UUID)p.get("invoice_id");
  Map<String,Object> inv=billing.lockInvoice(a,invoiceId);
  if(!"ISSUED".equals(inv.get("status")))throw BillingException.conflict("invoice_not_issued");
  long amount=((Number)p.get("amount_minor")).longValue(),total=((Number)inv.get("total_minor")).longValue(),paid=((Number)inv.get("paid_minor")).longValue(),al=((Number)inv.get("payer_allocated_minor")).longValue(),cr=((Number)inv.get("credited_minor")).longValue();
  if(paid+al+cr+amount>total)throw BillingException.conflict("amount_exceeds_balance");
  Map<String,Object> t=one("SELECT * FROM medicuria_operations.m19_tender_types WHERE cell_id=? AND facility_id=? AND code=?",a,p.get("tender_code"));
  String from=(String)p.get("status");
  long receipt=core.nextNumber(a,"RECEIPT");
  core.post(a,"PAYMENT","PAYMENT",paymentId,p.get("currency").toString(),null,
   List.of(new Line((String)t.get("ledger_account_code"),amount,0),new Line(core.systemAccount(a,"PATIENT_RECEIVABLE"),0,amount)));
  core.jdbc.update("UPDATE medicuria_operations.m19_payments SET status='CONFIRMED',receipt_number=?,gateway_ref=COALESCE(?,gateway_ref),resolved_by=?,resolved_at=clock_timestamp(),version=version+1 WHERE cell_id=? AND facility_id=? AND payment_id=?",
   receipt,gatewayRef,a.actor(),a.cell(),a.facility(),paymentId);
  core.jdbc.update("UPDATE medicuria_operations.m19_invoices SET paid_minor=paid_minor+?,version=version+1 WHERE cell_id=? AND facility_id=? AND invoice_id=?",amount,a.cell(),a.facility(),invoiceId);
  Number rec=(Number)p.get("received_minor");
  core.jdbc.update("INSERT INTO medicuria_operations.m19_receipts(cell_id,facility_id,receipt_number,payment_id,invoice_id,invoice_number,amount_minor,currency,tender_code,received_minor,change_minor,balance_after_minor,issued_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
   a.cell(),a.facility(),receipt,paymentId,invoiceId,inv.get("invoice_number"),amount,p.get("currency"),p.get("tender_code"),rec,rec==null?null:rec.longValue()-amount,total-paid-amount-al-cr,a.actor());
  core.event(c,"PAYMENT",paymentId,"CONFIRMED",from,"CONFIRMED","m19.payment.confirmed",
   Map.of("invoiceId",invoiceId.toString(),"amountMinor",amount,"currency",p.get("currency").toString(),"receiptNumber",receipt));
  billing.reconcile(c,invoiceId);billing.clearance.recalculateInvoice(c,invoiceId);
 }
 /** One payment with its present state. Needs m19:read. */
 public Map<String,Object> payment(OperationWorkflow.Actor a,UUID paymentId){
  a.require("m19:read");
  return core.scoped(a,()->{
   List<Map<String,Object>> r=core.jdbc.queryForList(PAYMENT_SQL+"WHERE p.cell_id=? AND p.facility_id=? AND p.payment_id=?",a.cell(),a.facility(),paymentId);
   if(r.isEmpty())throw BillingException.notFound("not_found");
   return r.getFirst();
  });
 }
 static final String PAYMENT_SQL="SELECT p.payment_id AS \"paymentId\",p.invoice_id AS \"invoiceId\",p.shift_id AS \"shiftId\",p.tender_code AS \"tenderCode\",p.amount_minor AS \"amountMinor\",p.currency,"+
  "p.received_minor AS \"receivedMinor\",p.group_id AS \"groupId\",p.business_key AS \"businessKey\",p.external_ref AS \"externalRef\",p.status,p.receipt_number AS \"receiptNumber\",p.failure_code AS \"failureCode\",p.version,p.created_at AS \"createdAt\",(EXISTS(SELECT 1 FROM medicuria_operations.m19_tender_types t WHERE t.cell_id=p.cell_id AND t.facility_id=p.facility_id AND t.code=p.tender_code AND (t.kind='CASH' OR t.requires_gateway)) OR v.payment_id IS NOT NULL) AS \"verified\",v.verified_by AS \"verifiedBy\",v.verified_at AS \"verifiedAt\",v.evidence_ref AS \"verificationEvidenceRef\","+
  "(SELECT ac.patient_ref FROM medicuria_operations.m19_invoices i JOIN medicuria_operations.m19_accounts ac ON ac.cell_id=i.cell_id AND ac.facility_id=i.facility_id AND ac.account_id=i.account_id "+
  "WHERE i.cell_id=p.cell_id AND i.facility_id=p.facility_id AND i.invoice_id=p.invoice_id) AS \"patientRef\","+
  "(SELECT ac.account_kind FROM medicuria_operations.m19_invoices i JOIN medicuria_operations.m19_accounts ac ON ac.cell_id=i.cell_id AND ac.facility_id=i.facility_id AND ac.account_id=i.account_id "+
  "WHERE i.cell_id=p.cell_id AND i.facility_id=p.facility_id AND i.invoice_id=p.invoice_id) AS \"accountKind\","+
  "(SELECT ac.customer_name FROM medicuria_operations.m19_invoices i JOIN medicuria_operations.m19_accounts ac ON ac.cell_id=i.cell_id AND ac.facility_id=i.facility_id AND ac.account_id=i.account_id "+
  "WHERE i.cell_id=p.cell_id AND i.facility_id=p.facility_id AND i.invoice_id=p.invoice_id) AS \"customerName\","+
  // Money given back and paid out. A transfer that never arrived (NOT_RECEIVED) was never money of the hospital: the payment's own state says so.
  "(SELECT COALESCE(sum(g.amount_minor),0)::bigint FROM medicuria_operations.m19_refunds g WHERE g.cell_id=p.cell_id AND g.facility_id=p.facility_id AND g.payment_id=p.payment_id AND g.status='SETTLED' AND g.kind<>'NOT_RECEIVED') AS \"refundedMinor\" "+
  "FROM medicuria_operations.m19_payments p LEFT JOIN medicuria_operations.m19_payment_verifications v ON v.cell_id=p.cell_id AND v.facility_id=p.facility_id AND v.payment_id=p.payment_id ";
 public List<Map<String,Object>> payments(OperationWorkflow.Actor a,UUID invoiceId,String status){return payments(a,invoiceId,status,false);}
 /** {@code unchecked}: only the transfers and mobile payments a second person has still to check, the oldest first, so none is hidden behind newer payments. */
 public List<Map<String,Object>> payments(OperationWorkflow.Actor a,UUID invoiceId,String status,boolean unchecked){return payments(a,invoiceId,status,unchecked,null,0,200);}
 /** The same list, one page at a time; {@code q} finds a receipt number, an outside reference, the payment's own key or the patient's name, in every state. */
 public List<Map<String,Object>> payments(OperationWorkflow.Actor a,UUID invoiceId,String status,boolean unchecked,String q,int offset,int limit){
  a.require("m19:read");BillingService.page(offset,limit);String find=BillingService.search(q);
  return core.scoped(a,()->{
   List<Map<String,Object>> rows=core.jdbc.queryForList(PAYMENT_SQL+"WHERE p.cell_id=? AND p.facility_id=? AND (?::uuid IS NULL OR p.invoice_id=?) AND (?::text IS NULL OR p.status=?) "+
    "AND (?::text IS NULL OR strpos(lower(concat_ws(' ',p.receipt_number,p.external_ref,p.business_key)),?)>0 OR EXISTS(SELECT 1 FROM medicuria_operations.m19_invoices i JOIN medicuria_operations.m19_accounts a "+
    "ON a.cell_id=i.cell_id AND a.facility_id=i.facility_id AND a.account_id=i.account_id WHERE i.cell_id=p.cell_id AND i.facility_id=p.facility_id AND i.invoice_id=p.invoice_id AND "+BillingService.PATIENT_NAMED+")) "+
    (unchecked?UNCHECKED+"ORDER BY p.created_at,p.payment_id":"ORDER BY p.created_at DESC,p.payment_id")+" LIMIT ? OFFSET ?",
    a.cell(),a.facility(),invoiceId,invoiceId,status,status,find,find,find,limit,offset);
   // What the paid bill is for (drawn Receipts list): the categories of its lines, each with the bill's own amount, not the part this payment covered.
   Map<UUID,List<Map<String,Object>>> categories=BillCategories.of(core,a,rows.stream().map(r->(UUID)r.get("invoiceId")).toList());
   for(Map<String,Object> r:rows){
    List<Map<String,Object>> of=categories.getOrDefault((UUID)r.get("invoiceId"),List.of());
    r.put("categories",of);r.put("orderCategory",BillCategories.main(of));
   }
   // The name the billing office already keeps for the patient: a cashier has no right to the patient register, and a receipt under a code helps nobody.
   // Who saw which names is recorded, as in the lists of deposits and accounts.
   Object[] refs=rows.stream().map(r->r.get("patientRef")).filter(java.util.Objects::nonNull).distinct().toArray();
   if(refs.length==0)return rows;
   Map<Object,Object> names=new java.util.HashMap<>();
   core.jdbc.query("SELECT patient_ref,display_name FROM medicuria_operations.m19_patient_labels WHERE cell_id=? AND facility_id=? AND patient_ref::text=ANY(string_to_array(?,','))",
    (java.sql.ResultSet x)->{names.put(x.getString(1),x.getString(2));},a.cell(),a.facility(),java.util.Arrays.stream(refs).map(Object::toString).collect(java.util.stream.Collectors.joining(",")));
   for(Map<String,Object> r:rows)if(r.get("patientRef")!=null)r.put("patientName",names.get(r.get("patientRef").toString()));
   List<String> named=names.keySet().stream().map(Object::toString).sorted().toList();
   if(!named.isEmpty())core.event(new Cmd(a,UUID.randomUUID()),"PATIENT_LABELS",a.facility(),"DISCLOSED",null,null,null,Map.of("list","PAYMENTS","patients",named));
   return rows;
  });
 }

 /** Payments p and deposits d that reached the hospital: one a second person marked "Not received" was never its money, so it is in no sum of money received. */
 static final String ARRIVED_PAYMENT="AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_refunds nr WHERE nr.cell_id=p.cell_id AND nr.facility_id=p.facility_id AND nr.payment_id=p.payment_id AND nr.kind='NOT_RECEIVED' AND nr.status='SETTLED') ",
  ARRIVED_DEPOSIT="AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_deposit_refunds nr WHERE nr.cell_id=d.cell_id AND nr.facility_id=d.facility_id AND nr.deposit_id=d.deposit_id AND nr.kind='NOT_RECEIVED' AND nr.status='SETTLED') ";

 /**
  * GET payments/totals?days=n: money received on each of the last n days of the hospital (today included) and today's money by hour, way to pay and
  * category, added up here over every confirmed payment. The lists of payments stop at 200 rows, so no screen adds up a day from them.
  * Payments are counted on the day they were confirmed, as on the receipts. Deposits and money given back stand beside them in fields of their own, so a
  * page can show the same money as the shift. A transfer marked as never received is neither money received nor money given back. Currencies are never added together. A payment is shared over the categories of its bill in proportion to their amounts on it; the parts add up to the payment.
  */
 public Map<String,Object> totals(OperationWorkflow.Actor a,int days){
  a.require("m19:read");
  if(days<1||days>366)throw BillingException.bad("invalid_days");
  java.time.ZoneId zone=billing.zone(a);
  java.time.LocalDate today=java.time.LocalDate.now(zone),first=today.minusDays(days-1L);
  java.sql.Timestamp from=java.sql.Timestamp.from(first.atStartOfDay(zone).toInstant()),day=java.sql.Timestamp.from(today.atStartOfDay(zone).toInstant()),
   until=java.sql.Timestamp.from(today.plusDays(1).atStartOfDay(zone).toInstant());
  String tz=zone.equals(java.time.ZoneOffset.UTC)?"UTC":zone.getId();
  String where="WHERE p.cell_id=? AND p.facility_id=? AND p.status='CONFIRMED' AND p.resolved_at>=? AND p.resolved_at<? "+ARRIVED_PAYMENT;
  return core.scoped(a,()->{
   Map<String,Map<String,Object>> out=new TreeMap<>();
   // A currency is listed as soon as it has a payment, a deposit or money given back.
   java.util.function.Function<Map<String,Object>,Map<String,Object>> of=row->out.computeIfAbsent(row.get("currency").toString().trim(),k->{
    Map<String,Object> m=new LinkedHashMap<>();List<Map<String,Object>> all=new ArrayList<>();
    for(java.time.LocalDate x=first;!x.isAfter(today);x=x.plusDays(1)){Map<String,Object> one=amount("day",x.toString(),0,0);one.put("depositsMinor",0L);one.put("depositReceipts",0L);all.add(one);}
    m.put("currency",k);m.put("todayMinor",0L);m.put("todayReceipts",0L);m.put("todayDepositsMinor",0L);m.put("todayDepositReceipts",0L);m.put("todayGivenBackMinor",0L);m.put("byDay",all);
    for(String part:List.of("byHour","byTender","byCategory","depositsByTender"))m.put(part,new ArrayList<Map<String,Object>>());
    return m;});
   for(Map<String,Object> r:core.jdbc.queryForList("SELECT p.currency,to_char(p.resolved_at AT TIME ZONE ?,'YYYY-MM-DD') AS d,sum(p.amount_minor) AS amount,count(*) AS receipts FROM medicuria_operations.m19_payments p "+where+"GROUP BY 1,2",
     tz,a.cell(),a.facility(),from,until)){
    Map<String,Object> c=of.apply(r);
    long amount=((Number)r.get("amount")).longValue(),receipts=((Number)r.get("receipts")).longValue();
    for(Map<String,Object> x:list(c,"byDay"))if(x.get("day").equals(r.get("d"))){x.put("amountMinor",amount);x.put("receipts",receipts);}
    if(today.toString().equals(r.get("d"))){c.put("todayMinor",amount);c.put("todayReceipts",receipts);}
   }
   // Deposits (direct payments too) count on the day they are received, not again when they are used on a bill.
   for(Map<String,Object> r:core.jdbc.queryForList("SELECT d.currency,to_char(d.issued_at AT TIME ZONE ?,'YYYY-MM-DD') AS d,d.tender_code,sum(d.amount_minor) AS amount,count(*) AS receipts FROM medicuria_operations.m19_folio_deposits d "+
     "WHERE d.cell_id=? AND d.facility_id=? AND d.issued_at>=? AND d.issued_at<? "+ARRIVED_DEPOSIT+"GROUP BY 1,2,3 ORDER BY 1,2,3",tz,a.cell(),a.facility(),from,until)){
    Map<String,Object> c=of.apply(r);
    long amount=((Number)r.get("amount")).longValue(),receipts=((Number)r.get("receipts")).longValue();
    for(Map<String,Object> x:list(c,"byDay"))if(x.get("day").equals(r.get("d"))){x.merge("depositsMinor",amount,(o,n)->(Long)o+(Long)n);x.merge("depositReceipts",receipts,(o,n)->(Long)o+(Long)n);}
    if(today.toString().equals(r.get("d"))){
     c.merge("todayDepositsMinor",amount,(o,n)->(Long)o+(Long)n);c.merge("todayDepositReceipts",receipts,(o,n)->(Long)o+(Long)n);
     list(c,"depositsByTender").add(amount("tenderCode",r.get("tender_code"),amount,receipts));
    }
   }
   String back="SELECT currency,amount_minor FROM medicuria_operations.%s WHERE cell_id=? AND facility_id=? AND status='SETTLED' AND kind IS DISTINCT FROM 'NOT_RECEIVED' AND settled_at>=? AND settled_at<?";
   String backAt="SELECT currency,settled_at,0,0,0,amount_minor FROM medicuria_operations.%s WHERE cell_id=? AND facility_id=? AND status='SETTLED' AND kind IS DISTINCT FROM 'NOT_RECEIVED' AND settled_at>=? AND settled_at<? ";
   for(Map<String,Object> r:core.jdbc.queryForList("SELECT x.currency,sum(x.amount_minor) AS amount FROM ("+back.formatted("m19_refunds")+" UNION ALL "+back.formatted("m19_deposit_refunds")+") x GROUP BY 1",
     a.cell(),a.facility(),day,until,a.cell(),a.facility(),day,until))
    of.apply(r).put("todayGivenBackMinor",((Number)r.get("amount")).longValue());
   // The hours of today hold the same money as the day: payments, deposits, and what was paid back, each in its own field.
   for(Map<String,Object> r:core.jdbc.queryForList("SELECT x.currency,extract(hour FROM x.moment AT TIME ZONE ?)::int AS h,sum(x.paid) AS amount,sum(x.receipts) AS receipts,sum(x.kept) AS kept,sum(x.back) AS back FROM ("+
     "SELECT p.currency,p.resolved_at AS moment,p.amount_minor AS paid,1 AS receipts,0 AS kept,0 AS back FROM medicuria_operations.m19_payments p "+where+
     "UNION ALL SELECT d.currency,d.issued_at,0,0,d.amount_minor,0 FROM medicuria_operations.m19_folio_deposits d WHERE d.cell_id=? AND d.facility_id=? AND d.issued_at>=? AND d.issued_at<? "+ARRIVED_DEPOSIT+
     "UNION ALL "+backAt.formatted("m19_refunds")+"UNION ALL "+backAt.formatted("m19_deposit_refunds")+") x GROUP BY 1,2 ORDER BY 1,2",
     tz,a.cell(),a.facility(),day,until,a.cell(),a.facility(),day,until,a.cell(),a.facility(),day,until,a.cell(),a.facility(),day,until)){
    Map<String,Object> m=amount("hour",((Number)r.get("h")).intValue(),((Number)r.get("amount")).longValue(),((Number)r.get("receipts")).longValue());
    m.put("depositsMinor",((Number)r.get("kept")).longValue());m.put("givenBackMinor",((Number)r.get("back")).longValue());list(of.apply(r),"byHour").add(m);
   }
   for(Map<String,Object> r:core.jdbc.queryForList("SELECT x.currency,x.tender_code,x.kind,sum(x.amount_minor) AS amount,count(*) AS receipts,COALESCE(sum(x.amount_minor) FILTER(WHERE NOT x.checked),0) AS waiting FROM ("+
     "SELECT p.currency,p.tender_code,t.kind,p.amount_minor,(t.kind='CASH' OR t.requires_gateway OR EXISTS(SELECT 1 FROM medicuria_operations.m19_payment_verifications v WHERE v.cell_id=p.cell_id AND v.facility_id=p.facility_id AND v.payment_id=p.payment_id)) AS checked "+
     "FROM medicuria_operations.m19_payments p JOIN medicuria_operations.m19_tender_types t ON t.cell_id=p.cell_id AND t.facility_id=p.facility_id AND t.code=p.tender_code "+where+") x GROUP BY 1,2,3 ORDER BY 1,2",
     a.cell(),a.facility(),day,until)){
    long amount=((Number)r.get("amount")).longValue(),waiting=((Number)r.get("waiting")).longValue();
    Map<String,Object> m=amount("tenderCode",r.get("tender_code"),amount,((Number)r.get("receipts")).longValue());
    m.put("kind",r.get("kind"));m.put("checkedMinor",amount-waiting);m.put("toCheckMinor",waiting);
    list(out.get(r.get("currency").toString().trim()),"byTender").add(m);
   }
   List<Map<String,Object>> bills=core.jdbc.queryForList("SELECT p.currency,p.invoice_id,sum(p.amount_minor) AS amount FROM medicuria_operations.m19_payments p "+where+"GROUP BY 1,2",a.cell(),a.facility(),day,until);
   Map<UUID,List<Map<String,Object>>> categories=BillCategories.of(core,a,bills.stream().map(r->(UUID)r.get("invoice_id")).toList());
   Map<String,Map<String,Long>> shares=new TreeMap<>();
   for(Map<String,Object> r:bills){
    Map<String,Long> into=shares.computeIfAbsent(r.get("currency").toString().trim(),k->new HashMap<>());
    BillCategories.share(categories.getOrDefault((UUID)r.get("invoice_id"),List.of()),((Number)r.get("amount")).longValue()).forEach((k,v)->into.merge(k,v,Long::sum));
   }
   shares.forEach((cur,by)->{for(String k:BillCategories.ORDER)if(by.getOrDefault(k,0L)!=0){Map<String,Object> m=new LinkedHashMap<>();m.put("category",k);m.put("amountMinor",by.get(k));list(out.get(cur),"byCategory").add(m);}});
   Map<String,Object> answer=new LinkedHashMap<>();
   answer.put("today",today.toString());answer.put("days",days);answer.put("timeZone",tz);answer.put("currencies",new ArrayList<>(out.values()));
   return answer;
  });
 }
 /**
  * GET payments/totals?from=YYYY-MM-DD&to=YYYY-MM-DD: the same answer, and beside it {@code period}: the money of those hospital days (both included)
  * per currency, by way of paying, by category of the bill and by the person who recorded it, for the reports of a chosen period. Both days must be
  * given, at most 366 days apart. The same rules as today's figures: confirmed payments on the day they were confirmed, deposits on the day they were
  * received and in fields of their own, nothing a second person marked "Not received", currencies never added together. Reads only.
  */
 public Map<String,Object> totals(OperationWorkflow.Actor a,int days,String from,String to){
  boolean noFrom=from==null||from.isBlank(),noTo=to==null||to.isBlank();
  if(noFrom&&noTo)return totals(a,days);
  a.require("m19:read");
  if(noFrom||noTo)throw BillingException.bad("invalid_period");
  // The time zone may come from another service: read before the transaction.
  LedgerSpan span=LedgerSpan.of(from,to,billing.zone(a));
  // 366 days, both ends included; one hour more for a day the clocks change.
  if(span.until().getTime()-span.from().getTime()>366L*86_400_000L+3_600_000L)throw BillingException.bad("period_too_long");
  Map<String,Object> answer=totals(a,days);
  String where="WHERE p.cell_id=? AND p.facility_id=? AND p.status='CONFIRMED' AND p.resolved_at>=? AND p.resolved_at<? "+ARRIVED_PAYMENT;
  String kept="WHERE d.cell_id=? AND d.facility_id=? AND d.issued_at>=? AND d.issued_at<? "+ARRIVED_DEPOSIT;
  Object[] q={a.cell(),a.facility(),span.from(),span.until()},twice={a.cell(),a.facility(),span.from(),span.until(),a.cell(),a.facility(),span.from(),span.until()};
  List<Map<String,Object>> currencies=core.scoped(a,()->{
   Map<String,Map<String,Object>> out=new TreeMap<>();
   java.util.function.Function<Map<String,Object>,Map<String,Object>> of=row->out.computeIfAbsent(row.get("currency").toString().trim(),k->{
    Map<String,Object> m=new LinkedHashMap<>();
    m.put("currency",k);m.put("amountMinor",0L);m.put("receipts",0L);m.put("depositsMinor",0L);m.put("depositReceipts",0L);m.put("givenBackMinor",0L);
    for(String part:List.of("byTender","depositsByTender","byCategory","byCashier"))m.put(part,new ArrayList<Map<String,Object>>());
    return m;});
   for(Map<String,Object> r:core.jdbc.queryForList("SELECT p.currency,p.tender_code,t.kind,sum(p.amount_minor) AS amount,count(*) AS receipts FROM medicuria_operations.m19_payments p "+
     "JOIN medicuria_operations.m19_tender_types t ON t.cell_id=p.cell_id AND t.facility_id=p.facility_id AND t.code=p.tender_code "+where+"GROUP BY 1,2,3 ORDER BY 1,2",q)){
    Map<String,Object> c=of.apply(r);long amount=((Number)r.get("amount")).longValue(),receipts=((Number)r.get("receipts")).longValue();
    Map<String,Object> m=amount("tenderCode",r.get("tender_code"),amount,receipts);m.put("kind",r.get("kind"));list(c,"byTender").add(m);
    c.merge("amountMinor",amount,(o,n)->(Long)o+(Long)n);c.merge("receipts",receipts,(o,n)->(Long)o+(Long)n);
   }
   for(Map<String,Object> r:core.jdbc.queryForList("SELECT d.currency,d.tender_code,sum(d.amount_minor) AS amount,count(*) AS receipts FROM medicuria_operations.m19_folio_deposits d "+kept+"GROUP BY 1,2 ORDER BY 1,2",q)){
    Map<String,Object> c=of.apply(r);long amount=((Number)r.get("amount")).longValue(),receipts=((Number)r.get("receipts")).longValue();
    list(c,"depositsByTender").add(amount("tenderCode",r.get("tender_code"),amount,receipts));
    c.merge("depositsMinor",amount,(o,n)->(Long)o+(Long)n);c.merge("depositReceipts",receipts,(o,n)->(Long)o+(Long)n);
   }
   String back="SELECT currency,amount_minor FROM medicuria_operations.%s WHERE cell_id=? AND facility_id=? AND status='SETTLED' AND kind IS DISTINCT FROM 'NOT_RECEIVED' AND settled_at>=? AND settled_at<?";
   for(Map<String,Object> r:core.jdbc.queryForList("SELECT x.currency,sum(x.amount_minor) AS amount FROM ("+back.formatted("m19_refunds")+" UNION ALL "+back.formatted("m19_deposit_refunds")+") x GROUP BY 1",twice))
    of.apply(r).put("givenBackMinor",((Number)r.get("amount")).longValue());
   // Who recorded the money: the person who took the payment at the desk, or who received the deposit. Payments and deposits stand apart, as everywhere.
   for(Map<String,Object> r:core.jdbc.queryForList("SELECT x.currency,x.cashier,sum(x.paid) AS amount,sum(x.receipts) AS receipts,sum(x.kept) AS deposits,sum(x.kept_receipts) AS deposit_receipts FROM ("+
     "SELECT p.currency,p.created_by AS cashier,p.amount_minor AS paid,1 AS receipts,0 AS kept,0 AS kept_receipts FROM medicuria_operations.m19_payments p "+where+
     "UNION ALL SELECT d.currency,d.received_by,0,0,d.amount_minor,1 FROM medicuria_operations.m19_folio_deposits d "+kept+") x GROUP BY 1,2 ORDER BY 1,2",twice)){
    Map<String,Object> m=amount("cashierId",String.valueOf(r.get("cashier")),((Number)r.get("amount")).longValue(),((Number)r.get("receipts")).longValue());
    m.put("depositsMinor",((Number)r.get("deposits")).longValue());m.put("depositReceipts",((Number)r.get("deposit_receipts")).longValue());list(of.apply(r),"byCashier").add(m);
   }
   // A payment is shared over the categories of its bill, as for today.
   List<Map<String,Object>> bills=core.jdbc.queryForList("SELECT p.currency,p.invoice_id,sum(p.amount_minor) AS amount FROM medicuria_operations.m19_payments p "+where+"GROUP BY 1,2",q);
   Map<UUID,List<Map<String,Object>>> categories=BillCategories.of(core,a,bills.stream().map(r->(UUID)r.get("invoice_id")).toList());
   Map<String,Map<String,Long>> shares=new TreeMap<>();
   for(Map<String,Object> r:bills){
    Map<String,Long> into=shares.computeIfAbsent(r.get("currency").toString().trim(),k->new HashMap<>());
    BillCategories.share(categories.getOrDefault((UUID)r.get("invoice_id"),List.of()),((Number)r.get("amount")).longValue()).forEach((k,v)->into.merge(k,v,Long::sum));
   }
   shares.forEach((cur,by)->{for(String k:BillCategories.ORDER)if(by.getOrDefault(k,0L)!=0){Map<String,Object> m=new LinkedHashMap<>();m.put("category",k);m.put("amountMinor",by.get(k));list(out.get(cur),"byCategory").add(m);}});
   List<Map<String,Object>> all=new ArrayList<>(out.values());return all;
  });
  Map<String,Object> period=new LinkedHashMap<>();
  period.put("from",from.strip());period.put("to",to.strip());period.put("currencies",currencies);
  answer.put("period",period);
  return answer;
 }
 private static Map<String,Object> amount(String key,Object value,long amount,long receipts){
  Map<String,Object> m=new LinkedHashMap<>();m.put(key,value);m.put("amountMinor",amount);m.put("receipts",receipts);return m;
 }
 /** One list of a currency; a currency first received while the totals are being read appears on the next read. */
 @SuppressWarnings("unchecked") private static List<Map<String,Object>> list(Map<String,Object> m,String key){return m==null?new ArrayList<>():(List<Map<String,Object>>)m.get(key);}

 // ------------------------------------------------------------------ receipts
 public Map<String,Object> receipt(OperationWorkflow.Actor a,UUID paymentId){
  a.require("m19:read");
  return core.scoped(a,()->receiptRow(a,paymentId));
 }
 private Map<String,Object> receiptRow(OperationWorkflow.Actor a,UUID paymentId){
  List<Map<String,Object>> r=core.jdbc.queryForList("SELECT receipt_number AS \"receiptNumber\",payment_id AS \"paymentId\",invoice_id AS \"invoiceId\",invoice_number AS \"invoiceNumber\",amount_minor AS \"amountMinor\","+
   "currency,tender_code AS \"tenderCode\",received_minor AS \"receivedMinor\",change_minor AS \"changeMinor\",balance_after_minor AS \"balanceAfterMinor\",issued_by AS \"issuedBy\",issued_at AS \"issuedAt\" "+
   "FROM medicuria_operations.m19_receipts WHERE cell_id=? AND facility_id=? AND payment_id=?",a.cell(),a.facility(),paymentId);
  if(r.isEmpty())throw BillingException.notFound("not_found");
  return r.getFirst();
 }

 // ------------------------------------------------------------------ refunds / reversals
 /**
  * Asks to give back a part or all of a payment. Needs m19:refund_request. No money moves here: another person decides ({@link #decideRefund})
  * and a cashier then pays it out ({@link #settleRefund}). The payment itself is never changed.
  */
 public Map<String,Object> requestRefund(Cmd c,UUID paymentId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:refund_request");
  // correctBill: the service was cancelled or charged too much, so the bill falls by the same amount when the money is given back.
  Body b=Body.of(raw,"amountMinor","reason","correctBill");
  Object correct=raw.get("correctBill");
  if(correct!=null&&!(correct instanceof Boolean))throw BillingException.bad("invalid_correctBill");
  return core.command(c,BillingCore.fingerprint("refund.request","id",paymentId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> p=one("SELECT * FROM medicuria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND payment_id=?",a,paymentId);
   if(p==null)throw BillingException.notFound("not_found");
   billing.lockInvoice(a,(UUID)p.get("invoice_id"));
   UUID id=UUID.randomUUID();long amt=b.minor("amountMinor");
   if(amt<=0)throw BillingException.bad("invalid_amountMinor");
   core.jdbc.update("INSERT INTO medicuria_operations.m19_refunds(cell_id,facility_id,refund_id,payment_id,invoice_id,amount_minor,currency,reason,requested_by,with_credit_note) VALUES(?,?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),id,paymentId,p.get("invoice_id"),amt,p.get("currency"),b.text("reason",240),a.actor(),Boolean.TRUE.equals(correct));
   core.event(c,"REFUND",id,"REQUESTED",null,"REQUESTED","m19.refund.requested",Map.of("paymentId",paymentId.toString(),"amountMinor",amt));
   return Map.of("refundId",id.toString(),"status","REQUESTED","version",1);
  });
 }
 /** Confirmed, not cash, not confirmed by an operator's own system, not checked, and not already taken off the bill. */
 private static final String UNCHECKED="AND p.status='CONFIRMED' AND v.payment_id IS NULL AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_tender_types t WHERE t.cell_id=p.cell_id AND t.facility_id=p.facility_id AND t.code=p.tender_code AND (t.kind='CASH' OR t.requires_gateway)) "+
  "AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_refunds n WHERE n.cell_id=p.cell_id AND n.facility_id=p.facility_id AND n.payment_id=p.payment_id AND n.kind='NOT_RECEIVED') ";
 /**
  * The person who checks transfers found that this money never reached the hospital. The payment stays on record; its amount is taken off the bill with
  * the mirror of its journal, so the patient owes it again. Never by the cashier who recorded it (unless the hospital lets one person do both), never after it was checked as received, and
  * nothing is paid out. The entry is made by the billing service and decided by the person who checked, whose reason is kept.
  */
 public Map<String,Object> notReceived(Cmd c,UUID paymentId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:payment_verify");
  Body b=Body.of(raw,"reason");String reason=b.text("reason",240);
  return core.command(c,BillingCore.fingerprint("payment.not_received","id",paymentId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> seen=one("SELECT * FROM medicuria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND payment_id=?",a,paymentId);
   if(seen==null)throw BillingException.notFound("not_found");
   UUID invoiceId=(UUID)seen.get("invoice_id");Map<String,Object> inv=billing.lockInvoice(a,invoiceId);
   Map<String,Object> p=one("SELECT * FROM medicuria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND payment_id=? FOR UPDATE",a,paymentId);
   Map<String,Object> t=one("SELECT * FROM medicuria_operations.m19_tender_types WHERE cell_id=? AND facility_id=? AND code=?",a,p.get("tender_code"));
   if(!"CONFIRMED".equals(p.get("status"))||"CASH".equals(t.get("kind"))||Boolean.TRUE.equals(t.get("requires_gateway")))throw BillingException.conflict("verification_not_applicable");
   boolean alone=core.alone(a,"transfer_check_needs_second_person",p.get("created_by"),"maker_checker_violation");
   if(one("SELECT payment_id FROM medicuria_operations.m19_payment_verifications WHERE cell_id=? AND facility_id=? AND payment_id=?",a,paymentId)!=null)throw BillingException.conflict("payment_already_verified");
   if(one("SELECT refund_id FROM medicuria_operations.m19_refunds WHERE cell_id=? AND facility_id=? AND payment_id=? AND status<>'REJECTED' LIMIT 1",a,paymentId)!=null)throw BillingException.conflict("payment_has_refund");
   UUID id=UUID.randomUUID();long amt=((Number)p.get("amount_minor")).longValue();
   core.jdbc.update("INSERT INTO medicuria_operations.m19_refunds(cell_id,facility_id,refund_id,payment_id,invoice_id,amount_minor,currency,reason,requested_by,kind) VALUES(?,?,?,?,?,?,?,?,?,'NOT_RECEIVED')",
    a.cell(),a.facility(),id,paymentId,invoiceId,amt,p.get("currency"),reason,ChargeCaptureService.CAPTURE_PRINCIPAL);
   core.jdbc.update("UPDATE medicuria_operations.m19_refunds SET status='APPROVED',decided_by=?,decided_at=clock_timestamp(),version=version+1 WHERE cell_id=? AND facility_id=? AND refund_id=?",a.actor(),a.cell(),a.facility(),id);
   core.post(a,"REFUND","REFUND",id,p.get("currency").toString(),null,
    List.of(new Line(core.systemAccount(a,"PATIENT_RECEIVABLE"),amt,0),new Line((String)t.get("ledger_account_code"),0,amt)));
   core.jdbc.update("UPDATE medicuria_operations.m19_refunds SET status='SETTLED',settled_by=?,settled_at=clock_timestamp(),settlement_ref='NOT_RECEIVED',version=version+1 WHERE cell_id=? AND facility_id=? AND refund_id=?",a.actor(),a.cell(),a.facility(),id);
   takeOffBill(c,inv,amt);
   core.event(c,"PAYMENT",paymentId,"NOT_RECEIVED","CONFIRMED","CONFIRMED","m19.payment.not_received",Map.of("invoiceId",invoiceId.toString(),"amountMinor",amt,"reversalId",id.toString()));
   if(alone)core.decidedAlone(c,"PAYMENT",paymentId,"CONFIRMED","NOT_RECEIVED");
   billing.clearance.recalculateInvoice(c,invoiceId);
   return Map.of("paymentId",paymentId.toString(),"status","NOT_RECEIVED","amountMinor",amt);
  });
 }
 /** The bill holds this much less money; one that was settled is open again. The caller holds the invoice. */
 private void takeOffBill(Cmd c,Map<String,Object> inv,long amt){
  OperationWorkflow.Actor a=c.actor();UUID invoiceId=(UUID)inv.get("invoice_id");
  boolean reopens="SETTLED".equals(inv.get("status"));   // the balance and the state change in one statement
  core.jdbc.update("UPDATE medicuria_operations.m19_invoices SET paid_minor=paid_minor-?,status=CASE WHEN status='SETTLED' THEN 'ISSUED' ELSE status END,"+
   "settled_at=CASE WHEN status='SETTLED' THEN NULL ELSE settled_at END,version=version+1 WHERE cell_id=? AND facility_id=? AND invoice_id=?",amt,a.cell(),a.facility(),invoiceId);
  if(reopens)core.event(c,"INVOICE",invoiceId,"REOPENED","SETTLED","ISSUED","m19.invoice.reopened",Map.of("reason","refund_settled"));
 }
 /** The decision: another person than the one who asked, unless the hospital lets one person do both (refund_needs_second_person). */
 public Map<String,Object> decideRefund(Cmd c,UUID refundId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:refund_approve");
  Body b=Body.of(raw,"decision","note","expectedVersion");
  return core.command(c,BillingCore.fingerprint("refund.decide","id",refundId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> r=lockRefund(a,refundId);
   if(b.optMinor("expectedVersion")!=null&&b.optMinor("expectedVersion")!=((Number)r.get("version")).longValue())throw BillingException.conflict("stale_version");
   if(!"REQUESTED".equals(r.get("status")))throw BillingException.conflict("invalid_state");
   boolean alone=core.alone(a,"refund_needs_second_person",r.get("requested_by"),"maker_checker_violation");
   String d=b.text("decision",8);
   if(!d.equals("APPROVE")&&!d.equals("REJECT"))throw BillingException.bad("invalid_decision");
   String next=d.equals("APPROVE")?"APPROVED":"REJECTED";
   core.jdbc.update("UPDATE medicuria_operations.m19_refunds SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,version=version+1 WHERE cell_id=? AND facility_id=? AND refund_id=?",
    next,a.actor(),b.optText("note",240),a.cell(),a.facility(),refundId);
   core.event(c,"REFUND",refundId,d,"REQUESTED",next,"m19.refund."+next.toLowerCase(Locale.ROOT),Map.of("paymentId",r.get("payment_id").toString()));
   if(alone)core.decidedAlone(c,"REFUND",refundId,next,d);
   AskerNotice.tell(core,c,r.get("requested_by"),AskerNotice.Subject.PAYMENT_REFUND,next.equals("APPROVED"),null,r.get("amount_minor"),r.get("currency"),b.optText("note",240));
   billing.clearance.recalculateInvoice(c,(UUID)r.get("invoice_id"));
   return Map.of("refundId",refundId.toString(),"status",next);
  });
 }
 /** Settles an APPROVED refund: cashier pays out, balanced journal, invoice re-evaluated (may reopen). */
 public Map<String,Object> settleRefund(Cmd c,UUID refundId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:cashier");
  Body b=Body.of(raw,"settlementRef");
  return core.command(c,BillingCore.fingerprint("refund.settle","id",refundId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> r=lockRefund(a,refundId);
   if(!"APPROVED".equals(r.get("status")))throw BillingException.conflict("invalid_state");
   UUID invoiceId=(UUID)r.get("invoice_id");Map<String,Object> invRow=billing.lockInvoice(a,invoiceId);
   Map<String,Object> p=one("SELECT * FROM medicuria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND payment_id=?",a,r.get("payment_id"));
   Map<String,Object> t=one("SELECT * FROM medicuria_operations.m19_tender_types WHERE cell_id=? AND facility_id=? AND code=?",a,p.get("tender_code"));
   if(Boolean.TRUE.equals(t.get("requires_gateway")))throw BillingException.notConfigured("gateway_refund_not_configured");
   long amt=((Number)r.get("amount_minor")).longValue();
   // Cash leaves the person's own open drawer, never more than it holds.
   UUID shift="CASH".equals(t.get("kind"))?CashDrawer.takeOut(core,a,r.get("currency"),amt):null;
   core.post(a,"REFUND","REFUND",refundId,r.get("currency").toString(),null,
    List.of(new Line(core.systemAccount(a,"PATIENT_RECEIVABLE"),amt,0),new Line((String)t.get("ledger_account_code"),0,amt)));
   core.jdbc.update("UPDATE medicuria_operations.m19_refunds SET status='SETTLED',shift_id=?,settled_by=?,settled_at=clock_timestamp(),settlement_ref=?,version=version+1 WHERE cell_id=? AND facility_id=? AND refund_id=?",
    shift,a.actor(),b.text("settlementRef",160),a.cell(),a.facility(),refundId);
   takeOffBill(c,invRow,amt);
   core.event(c,"REFUND",refundId,"SETTLED","APPROVED","SETTLED","m19.refund.settled",Map.of("invoiceId",invoiceId.toString(),"amountMinor",amt));
   // The refund was asked for because the service is not owed: the approved correction of the bill follows at once, so the patient does not owe it again.
   if(Boolean.TRUE.equals(r.get("with_credit_note")))billing.creditNote(new Cmd(new OperationWorkflow.Actor(ChargeCaptureService.CAPTURE_PRINCIPAL,a.cell(),a.facility(),Set.of("m19:cancel_invoice")),
     UUID.nameUUIDFromBytes(("m19-refund-credit|"+refundId).getBytes(java.nio.charset.StandardCharsets.UTF_8))),invoiceId,Map.of("amountMinor",amt,"reason",r.get("reason")));
   billing.clearance.recalculateInvoice(c,invoiceId);
   return Map.of("refundId",refundId.toString(),"status","SETTLED");
  });
 }
 /**
  * The refunds of a chosen period, added up over every one of them, of payments and of deposits, per currency. Money paid back counts on the day it was given
  * (as payments/totals counts it); asked, waiting and refused on the day of the request. A transfer that never arrived is not money given back. Read only.
  */
 public Map<String,Object> refundTotals(OperationWorkflow.Actor a,String from,String to){
  a.require("m19:read");
  if(from==null||from.isBlank()||to==null||to.isBlank())throw BillingException.bad("invalid_period");
  // The time zone may come from another service: read before the transaction.
  LedgerSpan span=LedgerSpan.of(from,to,billing.zone(a));
  if(span.until().getTime()-span.from().getTime()>366L*86_400_000L+3_600_000L)throw BillingException.bad("period_too_long");
  String part="SELECT r.currency,r.amount_minor,r.status,r.reason,(r.requested_at>=s.f AND r.requested_at<s.u) AS asked,(r.status='SETTLED' AND r.settled_at>=s.f AND r.settled_at<s.u) AS back FROM s JOIN medicuria_operations.",
   where=" r ON r.cell_id=s.cell AND r.facility_id=s.fac AND r.kind IS DISTINCT FROM 'NOT_RECEIVED' AND ((r.requested_at>=s.f AND r.requested_at<s.u) OR (r.settled_at>=s.f AND r.settled_at<s.u))";
  List<Map<String,Object>> rows=core.scoped(a,()->core.jdbc.queryForList("WITH s AS (SELECT ?::uuid AS cell,?::uuid AS fac,?::timestamptz AS f,?::timestamptz AS u),q AS ("+part+"m19_refunds"+where+" UNION ALL "+part+"m19_deposit_refunds"+where+") "+
   // The reason of a request may carry a note after a colon; the reasons are compared without it.
   "SELECT currency,COALESCE(NULLIF(btrim(split_part(reason,':',1)),''),'-') AS reason,count(*) FILTER(WHERE asked) AS asked,COALESCE(sum(amount_minor) FILTER(WHERE back),0) AS back,"+
   "COALESCE(sum(amount_minor) FILTER(WHERE asked AND status='REQUESTED'),0) AS waiting,COALESCE(sum(amount_minor) FILTER(WHERE asked AND status='REJECTED'),0) AS refused FROM q GROUP BY 1,2 ORDER BY 1,4 DESC,2",
   a.cell(),a.facility(),span.from(),span.until()));
  Map<String,Map<String,Object>> out=new TreeMap<>();
  for(Map<String,Object> r:rows){
   Map<String,Object> c=out.computeIfAbsent(r.get("currency").toString().trim(),k->{Map<String,Object> m=new LinkedHashMap<>();m.put("currency",k);
    for(String n:List.of("asked","paidBackMinor","waitingMinor","refusedMinor"))m.put(n,0L);m.put("byReason",new ArrayList<Map<String,Object>>());return m;});
   long back=((Number)r.get("back")).longValue();
   c.merge("asked",((Number)r.get("asked")).longValue(),(o,n)->(Long)o+(Long)n);c.merge("paidBackMinor",back,(o,n)->(Long)o+(Long)n);
   c.merge("waitingMinor",((Number)r.get("waiting")).longValue(),(o,n)->(Long)o+(Long)n);c.merge("refusedMinor",((Number)r.get("refused")).longValue(),(o,n)->(Long)o+(Long)n);
   if(back>0)list(c,"byReason").add(Map.of("reason",r.get("reason"),"amountMinor",back));
  }
  return Map.of("from",from.strip(),"to",to.strip(),"currencies",new ArrayList<>(out.values()));
 }
 public List<Map<String,Object>> refunds(OperationWorkflow.Actor a,String status){return refunds(a,status,null,null);}
 /** Refund requests, newest first, at most 200; with from and to only those asked for on these days (either may be left out). Needs m19:read. */
 public List<Map<String,Object>> refunds(OperationWorkflow.Actor a,String status,String from,String to){
  a.require("m19:read");
  LedgerSpan span=(from==null||from.isBlank())&&(to==null||to.isBlank())?LedgerSpan.ALL:LedgerSpan.of(from,to,billing.zone(a));
  return core.scoped(a,()->core.jdbc.queryForList("SELECT r.refund_id AS \"refundId\",r.payment_id AS \"paymentId\",r.invoice_id AS \"invoiceId\",r.amount_minor AS \"amountMinor\",r.currency,r.reason,r.status,r.requested_by AS \"requestedBy\",r.requested_at AS \"requestedAt\","+
   // Who asked and for which patient, as the other lists of requests say: the person who decides sees both, and their own request is marked.
   "(r.requested_by=?) AS \"requestedByMe\","+BillingCore.own("r","refund_needs_second_person")+"(SELECT ac.patient_ref FROM medicuria_operations.m19_invoices i JOIN medicuria_operations.m19_accounts ac ON ac.cell_id=i.cell_id AND ac.facility_id=i.facility_id AND ac.account_id=i.account_id "+
   "WHERE i.cell_id=r.cell_id AND i.facility_id=r.facility_id AND i.invoice_id=r.invoice_id) AS \"patientRef\","+
   "(SELECT ac.account_kind FROM medicuria_operations.m19_invoices i JOIN medicuria_operations.m19_accounts ac ON ac.cell_id=i.cell_id AND ac.facility_id=i.facility_id AND ac.account_id=i.account_id "+
  "WHERE i.cell_id=r.cell_id AND i.facility_id=r.facility_id AND i.invoice_id=r.invoice_id) AS \"accountKind\","+
   "(SELECT ac.customer_name FROM medicuria_operations.m19_invoices i JOIN medicuria_operations.m19_accounts ac ON ac.cell_id=i.cell_id AND ac.facility_id=i.facility_id AND ac.account_id=i.account_id "+
  "WHERE i.cell_id=r.cell_id AND i.facility_id=r.facility_id AND i.invoice_id=r.invoice_id) AS \"customerName\","+
   "r.decided_by AS \"decidedBy\",r.decision_note AS \"decisionNote\",r.settled_at AS \"settledAt\",r.settlement_ref AS \"settlementRef\",r.with_credit_note AS \"correctBill\",r.kind,r.version FROM medicuria_operations.m19_refunds r "+
   "WHERE r.cell_id=? AND r.facility_id=? AND (?::text IS NULL OR r.status=?) AND (?::timestamptz IS NULL OR r.requested_at>=?) AND (?::timestamptz IS NULL OR r.requested_at<?) ORDER BY r.requested_at DESC LIMIT 200",
   a.actor(),a.cell(),a.facility(),status,status,span.from(),span.from(),span.until(),span.until()));
 }
 private Map<String,Object> lockRefund(OperationWorkflow.Actor a,UUID id){
  try{return core.jdbc.queryForMap("SELECT * FROM medicuria_operations.m19_refunds WHERE cell_id=? AND facility_id=? AND refund_id=? FOR UPDATE",a.cell(),a.facility(),id);}
  catch(EmptyResultDataAccessException e){throw BillingException.notFound("not_found");}
 }
 private Map<String,Object> one(String sql,OperationWorkflow.Actor a,Object key){
  List<Map<String,Object>> r=core.jdbc.queryForList(sql,a.cell(),a.facility(),key);
  return r.isEmpty()?null:r.getFirst();
 }
}
