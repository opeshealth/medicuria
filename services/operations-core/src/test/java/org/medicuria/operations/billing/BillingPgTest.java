package org.medicuria.operations.billing;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.support.TransactionTemplate;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/**
 * M19 on real PostgreSQL (restricted runtime role, FORCE RLS). Synthetic fixtures only: every currency, code, price, rate,
 * account and tender below is created by the test through maker-checker; none is a policy value. A scripted in-test
 * PaymentGateway stands in for a provider (test double inside tests only).
 */
final class BillingPgTest {
 private static DataSource pool(String url,String user,String pw){
  com.zaxxer.hikari.HikariDataSource d=new com.zaxxer.hikari.HikariDataSource();
  d.setJdbcUrl(url==null?"jdbc:postgresql://127.0.0.1:1/none":url);d.setUsername(user);d.setPassword(pw);d.setMaximumPoolSize(6);d.setMinimumIdle(0);d.setInitializationFailTimeout(-1);return d;
 }
 private static final DataSource SHARED=pool(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private static final JdbcTemplate ADMIN=new JdbcTemplate(pool(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));
 private final DataSource shared=SHARED;
 JdbcTemplate admin(){return ADMIN;}
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}

 /** Scripted provider double. */
 static final class Gw implements PaymentGateway {
  final AtomicInteger charges=new AtomicInteger(),lookups=new AtomicInteger();
  volatile Result nextCharge=new Result(Outcome.CONFIRMED,"gw-1",null,null),nextLookup=new Result(Outcome.NOT_FOUND,null,null,null);
  volatile boolean crash;
  @Override public boolean configured(){return true;}
  @Override public Result charge(ChargeRequest r){
   charges.incrementAndGet();
   if(crash)throw new Error("simulated process crash after provider call");
   Result n=nextCharge;
   return n.outcome()==Outcome.CONFIRMED&&n.confirmedAmountMinor()==null?new Result(Outcome.CONFIRMED,n.gatewayRef(),r.amountMinor(),null):n;
  }
  volatile java.time.Duration finalAfter=null;
  @Override public java.time.Duration notFoundFinalAfter(){return finalAfter;}
  @Override public Result lookup(String k){lookups.incrementAndGet();return nextLookup;}
 }

 /** One isolated facility with the full (test-created) configuration. */
 final class Fx {
  final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID();
  final BillingCore core=new BillingCore(new JdbcTemplate(shared),JsonMapper.builder().build(),new DataSourceTransactionManager(shared),"medicuria_operations_runtime");
  final BillingConfigService config=new BillingConfigService(core);
  final BillingService billing=new BillingService(core);
  final Gw gw=new Gw();
  CashierService cashier;
  final OperationWorkflow.Actor maker=actor("m19:config","m19:read"),approver=actor("m19:config_approve","m19:read"),
   clerk=actor("m19:capture","m19:post","m19:invoice","m19:reverse_charge","m19:dispute","m19:read"),
   discounter=actor("m19:discount_approve","m19:read"),
   issuer=actor("m19:issue","m19:cancel_invoice","m19:dispute_resolve","m19:read"),
   cashierA=actor("m19:cashier","m19:refund_request","m19:read"),
   supervisor=actor("m19:shift_approve","m19:refund_approve","m19:read"),
   payer=actor("m19:payer","m19:read");
  OperationWorkflow.Actor actor(String...p){return new OperationWorkflow.Actor(UUID.randomUUID(),cell,fac,Set.of(p));}
  Cmd c(OperationWorkflow.Actor a){return new Cmd(a,UUID.randomUUID());}
  Fx(boolean withGateway){
   cashier=new CashierService(core,billing,withGateway?new StaticListableBeanFactory(Map.of("gw",gw)).getBeanProvider(PaymentGateway.class)
    :new StaticListableBeanFactory().getBeanProvider(PaymentGateway.class));
  }
  Map<String,Object> m(Object...kv){Map<String,Object> r=new LinkedHashMap<>();for(int i=0;i<kv.length;i+=2)r.put((String)kv[i],kv[i+1]);return r;}
  void cfg(String kind,Map<String,Object> body){
   var r=config.create(c(maker),kind,body);config.approve(c(approver),kind,(String)r.get("key"));
  }
  /** Full minimal configuration: price of CC1 = 1000 minor units with a synthetic 10.00% tax; CC0 free; tenders CASH, CARDX (gateway), BANK. */
  Fx configured(){
   cfg("currencies",m("code","XTS","minorDigits",2));
   for(String[] a:new String[][]{{"A_AR","ASSET","DEBIT"},{"A_PAYER","ASSET","DEBIT"},{"A_CLEAR","ASSET","DEBIT"},{"A_CASH","ASSET","DEBIT"},{"A_CARD","ASSET","DEBIT"},{"A_BANK","ASSET","DEBIT"},{"A_TAX","LIABILITY","CREDIT"},{"A_REV","REVENUE","CREDIT"}})
    cfg("ledger-accounts",m("code",a[0],"name","Test "+a[0],"accountType",a[1],"normalSide",a[2]));
   cfg("system-accounts",m("role","PATIENT_RECEIVABLE","accountCode","A_AR"));
   cfg("system-accounts",m("role","PAYER_RECEIVABLE","accountCode","A_PAYER"));
   cfg("system-accounts",m("role","PAYER_SETTLEMENT_CLEARING","accountCode","A_CLEAR"));
   cfg("system-accounts",m("role","TAX_PAYABLE","accountCode","A_TAX"));
   cfg("tax-rates",m("code","TAXT","rateBp",1000,"basisRef","TEST-TAX-BASIS"));
   cfg("charge-codes",m("code","CC1","description","Test service one","currency","XTS","taxCode","TAXT","revenueAccountCode","A_REV"));
   cfg("charge-codes",m("code","CC2","description","Test service two","currency","XTS","revenueAccountCode","A_REV"));
   cfg("charge-codes",m("code","CC0","description","Test free service","currency","XTS","revenueAccountCode","A_REV"));
   String from=Instant.now().minus(1,ChronoUnit.DAYS).toString();
   cfg("tariff-prices",m("chargeCode","CC1","currency","XTS","unitPriceMinor",1000,"effectiveFrom",from,"basisRef","TEST-TARIFF"));
   cfg("tariff-prices",m("chargeCode","CC2","currency","XTS","unitPriceMinor",500,"effectiveFrom",from,"basisRef","TEST-TARIFF"));
   cfg("tariff-prices",m("chargeCode","CC0","currency","XTS","unitPriceMinor",0,"effectiveFrom",from,"basisRef","TEST-TARIFF"));
   cfg("tender-types",m("code","CASH","kind","CASH","ledgerAccountCode","A_CASH"));
   cfg("tender-types",m("code","CARDX","kind","CARD","requiresGateway",true,"ledgerAccountCode","A_CARD"));
   cfg("tender-types",m("code","BANK","kind","BANK_TRANSFER","ledgerAccountCode","A_BANK"));
   return this;
  }
  UUID id(Map<String,Object> r,String k){return UUID.fromString(String.valueOf(r.get(k)));}
  UUID account(){return id(billing.openAccount(c(clerk),m("patientRef",UUID.randomUUID().toString(),"currency","XTS")),"accountId");}
  UUID postedCharge(UUID acct,String code,int qty){
   var ch=billing.capture(c(clerk),m("accountId",acct.toString(),"chargeCode",code,"quantity",qty,"sourceKind","ORDER","sourceRef","ref-"+UUID.randomUUID()));
   UUID id=id(ch,"chargeId");billing.post(c(clerk),id,m());return id;
  }
  /** Issued invoice of CC1 x2 = 2000 net + 200 tax = 2200. */
  UUID issuedInvoice(){
   UUID acct=account();postedCharge(acct,"CC1",2);
   UUID inv=id(billing.draftInvoice(c(clerk),acct),"invoiceId");
   billing.issueInvoice(c(issuer),inv,m());return inv;
  }
  UUID openShift(OperationWorkflow.Actor cashierActor,long floatMinor){
   return id(cashier.openShift(c(cashierActor),m("currency","XTS","openingFloatMinor",floatMinor)),"shiftId");
  }
  Map<String,Object> pay(OperationWorkflow.Actor a,UUID inv,String tender,long amt,String key,Object... extra){
   Map<String,Object> body=m("invoiceId",inv.toString(),"tenderCode",tender,"amountMinor",amt,"businessKey",key);
   for(int i=0;i+1<extra.length;i+=2)body.put((String)extra[i],extra[i+1]);
   return cashier.pay(c(a),body);
  }
  /** A hospital setting of M19, as the administrator would save it: a later value is a new version, never a deletion. */
  void setting(String key,int value){
   admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M19',?,?::jsonb,?) "+
    "ON CONFLICT(cell_id,facility_id,module_id,setting_key) DO UPDATE SET value=EXCLUDED.value,version=facility_settings.version+1,updated_by=EXCLUDED.updated_by",cell,fac,key,String.valueOf(value),UUID.randomUUID());
  }
  Map<String,Object> invoice(UUID inv){return billing.invoiceDetail(clerk,inv);}
  long count(String table){return admin().queryForObject("SELECT count(*) FROM medicuria_operations."+table+" WHERE cell_id=? AND facility_id=?",Long.class,cell,fac);}
  void balancedLedger(){
   Map<String,Object> t=admin().queryForMap("SELECT COALESCE(sum(debit_minor),0) d,COALESCE(sum(credit_minor),0) c FROM medicuria_operations.m19_journal_lines WHERE cell_id=? AND facility_id=?",cell,fac);
   assertEquals(t.get("d"),t.get("c"));
  }
 }
 /** A price without a tariff reference is kept for the person who decides it; the answer warns only when the hospital asks for the reference. */
 @Test void aPriceWithoutATariffReferenceIsKeptAndTheAnswerWarnsWhenAsked(){
  ready();var f=new Fx(false).configured();String later=Instant.now().plus(30,ChronoUnit.DAYS).toString();
  var body=f.m("chargeCode","CC1","currency","XTS","unitPriceMinor",1200,"effectiveFrom",later);
  var quiet=f.config.create(f.c(f.maker),"tariff-prices",body);
  assertFalse(quiet.containsKey("warning"));
  assertEquals("New item",admin().queryForObject("SELECT basis_ref FROM medicuria_operations.m19_tariff_prices WHERE price_id=?",String.class,f.id(quiet,"key")));
  f.setting("tariff_basis_reference_required",1);
  var warned=f.config.create(f.c(f.maker),"tariff-prices",body);
  assertEquals("tariff_basis_missing",warned.get("warning"));assertEquals("DRAFT",warned.get("status"));
  body.put("basisRef","TEST-TARIFF");
  assertFalse(f.config.create(f.c(f.maker),"tariff-prices",body).containsKey("warning"));
 }
 private static BillingException code(String expected,org.junit.jupiter.api.function.Executable e){
  BillingException x=assertThrows(BillingException.class,e);
  assertTrue(x.getMessage().startsWith(expected),"expected "+expected+" got "+x.getMessage());return x;
 }
 private static String chain(Throwable t){StringBuilder s=new StringBuilder();while(t!=null){s.append(t.getMessage()).append(' ');t=t.getCause();}return s.toString();}

 /** One cashier on duty can finish the day: the own shift is counted and closed by its cashier unless the hospital wants a second person. */
 @Test void theCashierClosesTheOwnShiftButNeverAColleaguesWithoutTheGrant(){
  ready();Fx f=new Fx(false).configured();
  UUID own=f.openShift(f.cashierA,500);
  f.pay(f.cashierA,f.issuedInvoice(),"CASH",2200,"own-close","receivedMinor",2200);
  var other=f.actor("m19:cashier","m19:read");
  assertThrows(WorkflowViolation.class,()->f.cashier.closeShift(f.c(other),own,f.m("countedCashMinor",2700)));
  assertThrows(WorkflowViolation.class,()->f.cashier.closeShift(f.c(f.clerk),own,f.m("countedCashMinor",2700)));
  code("variance_reason_required",()->f.cashier.closeShift(f.c(f.cashierA),own,f.m("countedCashMinor",2690)));
  assertEquals("CLOSED",f.cashier.closeShift(f.c(f.cashierA),own,f.m("countedCashMinor",2700)).get("status"));
  assertEquals(Boolean.TRUE,admin().queryForObject("SELECT single_person_allowed AND closed_by=cashier_id FROM medicuria_operations.m19_shifts WHERE facility_id=? AND shift_id=?",Boolean.class,f.fac,own));
 }

 /** V1392: a bill opened by a person leaves one line with the reader and the patient; the service's own reads and a refused opening leave none. */
 @Test void openingABillLeavesALineWithTheReaderAndThePatient(){
  ready();Fx f=new Fx(false).configured();UUID inv=f.issuedInvoice();
  f.invoice(inv);assertEquals(0,f.count("m19_bill_reads"),"a read inside the service is nobody opening a bill");
  assertThrows(RuntimeException.class,()->f.billing.openedInvoice(f.clerk,UUID.randomUUID()));
  assertEquals(0,f.count("m19_bill_reads"));
  var shown=f.billing.openedInvoice(f.clerk,inv);
  UUID acct=f.id(shown,"accountId");f.billing.openedAccount(f.clerk,acct);
  var rows=admin().queryForList("SELECT opened,record_id,patient_ref::text p,actor_id FROM medicuria_operations.m19_bill_reads WHERE facility_id=? ORDER BY read_at",f.fac);
  assertEquals(List.of("INVOICE","ACCOUNT"),rows.stream().map(r->r.get("opened")).toList());
  assertEquals(List.of(inv,acct),rows.stream().map(r->r.get("record_id")).toList());
  for(var r:rows){assertEquals(String.valueOf(shown.get("patientRef")),r.get("p"));assertEquals(f.clerk.actor(),r.get("actor_id"));}
 }

 @Test void everythingFailsClosedWhenNothingIsConfigured(){
  ready();Fx f=new Fx(false);
  assertEquals(0,f.count("m19_currencies")+f.count("m19_charge_codes")+f.count("m19_tariff_prices")+f.count("m19_tender_types")+f.count("m19_ledger_accounts")+f.count("m19_tax_rates")+f.count("m19_system_accounts"));
  var e=code("currency_not_configured",()->f.billing.openAccount(f.c(f.clerk),f.m("patientRef",UUID.randomUUID().toString(),"currency","XTS")));
  assertEquals(422,e.status());
  code("currency_not_configured",()->f.cashier.openShift(f.c(f.cashierA),f.m("currency","XTS","openingFloatMinor",0)));
  // a configured currency alone is still not enough to price or post anything
  f.cfg("currencies",f.m("code","XTS","minorDigits",2));
  UUID acct=f.account();
  code("charge_code_not_configured",()->f.billing.capture(f.c(f.clerk),f.m("accountId",acct.toString(),"chargeCode","CC1","quantity",1,"sourceKind","ORDER","sourceRef","r1")));
  f.cfg("ledger-accounts",f.m("code","A_REV","name","Rev","accountType","REVENUE","normalSide","CREDIT"));
  f.cfg("charge-codes",f.m("code","CC1","description","d","currency","XTS","revenueAccountCode","A_REV"));
  code("tariff_not_configured",()->f.billing.capture(f.c(f.clerk),f.m("accountId",acct.toString(),"chargeCode","CC1","quantity",1,"sourceKind","ORDER","sourceRef","r1")));
  assertEquals(0,f.count("m19_charges"));
 }

 @Test void makerCheckerOnConfigurationIsEnforcedByServiceAndDatabase(){
  ready();Fx f=new Fx(false);
  var r=f.config.create(f.c(f.maker),"currencies",f.m("code","XTS","minorDigits",2));
  var both=f.actor("m19:config","m19:config_approve");
  var mine=f.config.create(f.c(both),"currencies",f.m("code","XTA","minorDigits",2));
  code("maker_checker_violation",()->f.config.approve(f.c(both),"currencies",(String)mine.get("key")));
  assertThrows(WorkflowViolation.class,()->f.config.approve(f.c(f.maker),"currencies",(String)r.get("key")));
  // the database refuses a self-approval even if the service were bypassed
  String sql="UPDATE medicuria_operations.m19_currencies SET status='ACTIVE',approved_by=created_by,approved_at=now() WHERE cell_id=? AND facility_id=? AND code='XTS'";
  assertTrue(chain(assertThrows(Exception.class,()->admin().update(sql,f.cell,f.fac))).contains("m19_config_invalid_transition"));
  f.config.approve(f.c(f.approver),"currencies",(String)r.get("key"));
  // ACTIVE configuration is frozen
  assertTrue(chain(assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.m19_currencies SET minor_digits=3 WHERE cell_id=? AND facility_id=? AND code='XTS'",f.cell,f.fac))).contains("m19_config_frozen"));
  assertTrue(chain(assertThrows(Exception.class,()->admin().update("DELETE FROM medicuria_operations.m19_currencies WHERE cell_id=? AND facility_id=?",f.cell,f.fac))).contains("m19_config_no_delete"));
 }

 /** V1324: a proposal can be refused, is never in force, and may be proposed again; an entry that was in force never comes back. */
 @Test void aProposalCanBeRefusedAndProposedAgainButAnApprovedEntryNever(){
  ready();Fx f=new Fx(false);
  f.config.create(f.c(f.maker),"currencies",f.m("code","XTR","minorDigits",2));
  assertThrows(WorkflowViolation.class,()->f.config.retire(f.c(f.maker),"currencies","XTR"),"the proposer's right does not refuse");
  f.config.retire(f.c(f.approver),"currencies","XTR");
  String q="SELECT status,approved_by,retired_at IS NOT NULL AS ended,minor_digits FROM medicuria_operations.m19_currencies WHERE cell_id=? AND facility_id=? AND code=?";
  var refused=admin().queryForMap(q,f.cell,f.fac,"XTR");
  assertEquals("RETIRED",refused.get("status"));assertNull(refused.get("approved_by"));assertEquals(true,refused.get("ended"));
  code("invalid_state",()->f.config.approve(f.c(f.approver),"currencies","XTR"));
  code("invalid_state",()->f.config.retire(f.c(f.approver),"currencies","XTR"));
  // proposed again with other content, by another person, who may not approve it either
  var both=f.actor("m19:config","m19:config_approve");
  f.config.create(f.c(both),"currencies",f.m("code","XTR","minorDigits",0));
  code("maker_checker_violation",()->f.config.approve(f.c(both),"currencies","XTR"));
  code("config_name_in_use",()->f.config.create(f.c(f.maker),"currencies",f.m("code","XTR","minorDigits",2)));
  f.config.approve(f.c(f.approver),"currencies","XTR");
  assertEquals("ACTIVE",admin().queryForMap(q,f.cell,f.fac,"XTR").get("status"));
  // once in force, ended means ended
  f.config.retire(f.c(f.approver),"currencies","XTR");
  assertNotNull(admin().queryForMap(q,f.cell,f.fac,"XTR").get("approved_by"));
  code("config_name_in_use",()->f.config.create(f.c(f.maker),"currencies",f.m("code","XTR","minorDigits",2)));
  assertTrue(chain(assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.m19_currencies SET status='DRAFT',approved_by=NULL,approved_at=NULL,retired_at=NULL WHERE cell_id=? AND facility_id=? AND code='XTR'",f.cell,f.fac))).contains("m19_config_invalid_transition"));
 }

 /** A price has an id of its own: refusing it leaves the charge code free for the next proposal. */
 @Test void aProposedPriceCanBeRefused(){
  ready();Fx f=new Fx(false).configured();
  String from=Instant.now().plus(5,ChronoUnit.DAYS).toString();
  var p=f.config.create(f.c(f.maker),"tariff-prices",f.m("chargeCode","CC1","currency","XTS","unitPriceMinor",1200,"effectiveFrom",from,"basisRef","TEST"));
  f.config.retire(f.c(f.approver),"tariff-prices",(String)p.get("key"));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_tariff_prices WHERE cell_id=? AND facility_id=? AND status='RETIRED' AND approved_by IS NULL",Long.class,f.cell,f.fac));
 }

 /** MONEY-08: the balance printed on a receipt leaves out what a credit note already took off the bill. */
 @Test void theReceiptBalanceSubtractsCreditNotes(){
  ready();Fx f=new Fx(false).configured();UUID inv=f.issuedInvoice();f.openShift(f.cashierA,0);   // 2200 due
  f.billing.creditNote(f.c(f.issuer),inv,f.m("amountMinor",700,"reason","Test: counted twice"));
  f.pay(f.cashierA,inv,"CASH",1000,"credit-then-pay","receivedMinor",1000);
  assertEquals(500L,admin().queryForObject("SELECT balance_after_minor FROM medicuria_operations.m19_receipts WHERE cell_id=? AND facility_id=? AND invoice_id=?",Long.class,f.cell,f.fac,inv));
 }

 @Test void tariffWindowsCannotOverlapAndMustMatchCurrency(){
  ready();Fx f=new Fx(false);
  f.cfg("currencies",f.m("code","XTS","minorDigits",2));f.cfg("currencies",f.m("code","XTB","minorDigits",2));
  f.cfg("ledger-accounts",f.m("code","A_REV","name","Rev","accountType","REVENUE","normalSide","CREDIT"));
  f.cfg("charge-codes",f.m("code","CC1","description","d","currency","XTS","revenueAccountCode","A_REV"));
  String from=Instant.now().minus(2,ChronoUnit.DAYS).toString();
  f.cfg("tariff-prices",f.m("chargeCode","CC1","currency","XTS","unitPriceMinor",100,"effectiveFrom",from,"basisRef","B"));
  var second=f.config.create(f.c(f.maker),"tariff-prices",f.m("chargeCode","CC1","currency","XTS","unitPriceMinor",200,"effectiveFrom",from,"basisRef","B"));
  var ex=assertThrows(Exception.class,()->f.config.approve(f.c(f.approver),"tariff-prices",(String)second.get("key")));
  assertTrue(chain(ex).contains("m19_tariff_window_overlap"),chain(ex));
  assertTrue(chain(assertThrows(Exception.class,()->f.config.create(f.c(f.maker),"tariff-prices",f.m("chargeCode","CC1","currency","XTB","unitPriceMinor",1,"effectiveFrom",from,"basisRef","B")))).contains("m19_tariff_currency_mismatch"));
 }

 @Test void fullLifecycleChargeToSettledWithBalancedLedgerGapFreeNumbersAndShiftReconciliation(){
  ready();Fx f=new Fx(false).configured();
  UUID acct=f.account();
  var ch=f.billing.capture(f.c(f.clerk),f.m("accountId",acct.toString(),"chargeCode","CC1","quantity",2,"sourceKind","ORDER","sourceRef","o-1","notes"," Asked at the desk "));
  assertEquals("Asked at the desk",f.billing.charges(f.clerk,acct).getFirst().get("notes"),"the notes written with the charge are kept");
  assertEquals("CALCULATED",ch.get("status"));assertEquals(2000L,((Number)ch.get("netMinor")).longValue());assertEquals(200L,((Number)ch.get("taxMinor")).longValue());
  UUID chId=f.id(ch,"chargeId");
  assertEquals(0,f.count("m19_journals"));
  f.billing.post(f.c(f.clerk),chId,f.m());
  assertEquals(1,f.count("m19_journals"));f.balancedLedger();
  var inv=f.billing.draftInvoice(f.c(f.clerk),acct);UUID invId=f.id(inv,"invoiceId");
  assertEquals(2200L,((Number)inv.get("totalMinor")).longValue());
  code("maker_checker_violation",()->f.billing.issueInvoice(f.c(new OperationWorkflow.Actor(f.clerk.actor(),f.cell,f.fac,Set.of("m19:issue","m19:read"))),invId,f.m()));
  var issued=f.billing.issueInvoice(f.c(f.issuer),invId,f.m());
  assertEquals(1L,((Number)issued.get("invoiceNumber")).longValue());
  code("invalid_state",()->f.billing.issueInvoice(f.c(f.issuer),invId,f.m()));
  // cash needs an open shift owned by the cashier
  code("open_shift_required",()->f.pay(f.cashierA,invId,"CASH",1100,"bk-0","receivedMinor",1100));
  UUID shift=f.openShift(f.cashierA,500);
  code("shift_already_open",()->f.openShift(f.cashierA,0));
  code("invalid_receivedMinor",()->f.pay(f.cashierA,invId,"CASH",1100,"bk-0","receivedMinor",1000));
  var p1=f.pay(f.cashierA,invId,"CASH",1100,"bk-1","receivedMinor",1500);
  assertEquals("CONFIRMED",p1.get("status"));assertEquals(1L,((Number)p1.get("receiptNumber")).longValue());
  var rc=f.cashier.receipt(f.cashierA,f.id(p1,"paymentId"));
  assertEquals(400L,((Number)rc.get("changeMinor")).longValue());assertEquals(1100L,((Number)rc.get("balanceAfterMinor")).longValue());
  assertEquals("ISSUED",f.invoice(invId).get("status"));
  code("amount_exceeds_balance",()->f.pay(f.cashierA,invId,"CASH",1101,"bk-x","receivedMinor",1101));
  var p2=f.pay(f.cashierA,invId,"CASH",1100,"bk-2","receivedMinor",1100);
  assertEquals(2L,((Number)p2.get("receiptNumber")).longValue());
  assertEquals("SETTLED",f.invoice(invId).get("status"));
  code("invoice_not_issued",()->f.pay(f.cashierA,invId,"CASH",1,"bk-3","receivedMinor",1));
  f.balancedLedger();
  // outbox / audit written with the state changes
  assertTrue(f.count("m19_outbox")>=5);
  List<String> types=admin().queryForList("SELECT DISTINCT event_type FROM medicuria_operations.m19_outbox WHERE cell_id=? AND facility_id=?",String.class,f.cell,f.fac);
  assertTrue(types.containsAll(List.of("m19.charge.posted","m19.invoice.issued","m19.payment.confirmed","m19.invoice.settled")),types.toString());
  assertEquals(f.count("m19_outbox"),admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_audit_events a WHERE cell_id=? AND facility_id=? AND EXISTS(SELECT 1 FROM medicuria_operations.m19_outbox o WHERE o.event_id=a.event_id)",Long.class,f.cell,f.fac));
  // shift reconciliation: expected 500 + 2200 = 2700
  f.setting("shift_close_second_person",1);
  code("shift_close_needs_second_person",()->f.cashier.closeShift(f.c(f.cashierA),shift,f.m("countedCashMinor",2700)));
  code("variance_reason_required",()->f.cashier.closeShift(f.c(f.supervisor),shift,f.m("countedCashMinor",2650)));
  var closed=f.cashier.closeShift(f.c(f.supervisor),shift,f.m("countedCashMinor",2650,"varianceReason","synthetic short count"));
  assertEquals(2700L,((Number)closed.get("expectedCashMinor")).longValue());assertEquals(-50L,((Number)closed.get("varianceMinor")).longValue());
  code("invalid_state",()->f.cashier.closeShift(f.c(f.supervisor),shift,f.m("countedCashMinor",2650,"varianceReason","x")));
  // trial balance: AR nets to zero once fully paid
  Map<String,Object> ar=f.billing.trialBalance(f.clerk).stream().filter(r->"A_AR".equals(r.get("accountCode"))).findFirst().orElseThrow();
  assertEquals(((Number)ar.get("debitMinor")).longValue(),((Number)ar.get("creditMinor")).longValue());
 }

 @Test void commandsAndPaymentsAreIdempotent(){
  ready();Fx f=new Fx(false).configured();
  UUID acct=f.account();
  Cmd cmd=f.c(f.clerk);
  var body=f.m("accountId",acct.toString(),"chargeCode","CC2","quantity",3,"sourceKind","ORDER","sourceRef","o-9");
  var a=f.billing.capture(cmd,body);var b=f.billing.capture(cmd,new LinkedHashMap<>(body));
  assertEquals(a,b);assertEquals(1,f.count("m19_charges"));
  var diff=new LinkedHashMap<>(body);diff.put("quantity",4);
  code("idempotency_collision",()->f.billing.capture(cmd,diff));
  // the same source line cannot be charged twice under a new command id
  code("charge_already_captured",()->f.billing.capture(f.c(f.clerk),body));
  // payments: business key
  UUID inv=f.issuedInvoice();f.openShift(f.cashierA,0);
  var p=f.pay(f.cashierA,inv,"CASH",1000,"BK-A","receivedMinor",1000);
  var again=f.pay(f.cashierA,inv,"CASH",1000,"BK-A","receivedMinor",1000);
  assertEquals(p.get("paymentId"),again.get("paymentId"));assertEquals(1,f.count("m19_receipts"));
  code("idempotency_collision",()->f.pay(f.cashierA,inv,"CASH",900,"BK-A","receivedMinor",900));
  // the receipts list carries the name the billing office keeps, and records that it was shown; without one the row has no name
  assertNull(f.cashier.payments(f.cashierA,inv,null).getFirst().get("patientName"));
  UUID patient=admin().queryForObject("SELECT ac.patient_ref FROM medicuria_operations.m19_invoices i JOIN medicuria_operations.m19_accounts ac ON ac.cell_id=i.cell_id AND ac.facility_id=i.facility_id AND ac.account_id=i.account_id WHERE i.cell_id=? AND i.invoice_id=?",UUID.class,f.cell,inv);
  admin().update("INSERT INTO medicuria_operations.m19_patient_labels(cell_id,facility_id,patient_ref,display_name) VALUES(?,?,?,?)",f.cell,f.fac,patient,"Test Patient");
  assertEquals("Test Patient",f.cashier.payments(f.cashierA,inv,null).getFirst().get("patientName"));
  // same key from two threads at once still yields one payment and one receipt
  ExecutorService ex=Executors.newFixedThreadPool(2);
  try{
   List<Future<Object>> fs=new ArrayList<>();
   for(int i=0;i<2;i++)fs.add(ex.submit(()->f.pay(f.cashierA,inv,"CASH",500,"BK-RACE","receivedMinor",500).get("paymentId")));
   assertEquals(fs.get(0).get(),fs.get(1).get());
  }catch(Exception e){fail(e);}finally{ex.shutdownNow();}
  assertEquals(2,f.count("m19_receipts"));
 }

 @Test void gatewayTenderFailsClosedWhenNoProviderIsConfigured(){
  ready();Fx f=new Fx(false).configured();
  UUID inv=f.issuedInvoice();
  var e=code("gateway_not_configured",()->f.pay(f.cashierA,inv,"CARDX",100,"G-1","externalRef","slip"));
  assertEquals(422,e.status());
  assertEquals(0,f.count("m19_payments"));
  // a non-gateway tender still works and needs a reference
  code("invalid_externalRef",()->f.pay(f.cashierA,inv,"BANK",100,"B-0"));
  assertEquals("CONFIRMED",f.pay(f.cashierA,inv,"BANK",100,"B-1","externalRef","transfer-ref-1").get("status"));
 }

 @Test void gatewayTimeoutIsUnknownPendingLookupReservesTheAmountAndNeverChargesTwice(){
  ready();Fx f=new Fx(true).configured();
  UUID inv=f.issuedInvoice();
  f.gw.nextCharge=new PaymentGateway.Result(PaymentGateway.Outcome.TIMEOUT,null,null,"timeout");
  var p=f.pay(f.cashierA,inv,"CARDX",2200,"G-T","externalRef","slip-1");
  assertEquals("UNKNOWN_PENDING_LOOKUP",p.get("status"));assertEquals(1,f.gw.charges.get());
  assertEquals("ISSUED",f.invoice(inv).get("status"));assertEquals(0L,((Number)f.invoice(inv).get("paidMinor")).longValue());
  // the full amount is reserved: no second charge for it, and a repeat of the same business key never reaches the provider
  code("amount_exceeds_balance",()->f.pay(f.cashierA,inv,"CARDX",100,"G-T2","externalRef","slip-2"));
  assertEquals(p.get("paymentId"),f.pay(f.cashierA,inv,"CARDX",2200,"G-T","externalRef","slip-1").get("paymentId"));
  assertEquals(1,f.gw.charges.get());
  code("invoice_has_settlement_activity",()->f.billing.cancelInvoice(f.c(f.issuer),inv,f.m("reason","x")));
  // lookup cannot invent success: provider still unsure -> stays unknown
  f.gw.nextLookup=new PaymentGateway.Result(PaymentGateway.Outcome.TIMEOUT,null,null,"timeout");
  assertEquals("UNKNOWN_PENDING_LOOKUP",f.cashier.lookup(f.c(f.cashierA),f.id(p,"paymentId")).get("status"));
  // provider confirms a DIFFERENT amount -> never auto-confirmed
  f.gw.nextLookup=new PaymentGateway.Result(PaymentGateway.Outcome.CONFIRMED,"gw-9",1L,null);
  assertEquals("UNKNOWN_PENDING_LOOKUP",f.cashier.lookup(f.c(f.cashierA),f.id(p,"paymentId")).get("status"));
  // provider confirms the right amount -> receipt, ledger, settled
  f.gw.nextLookup=new PaymentGateway.Result(PaymentGateway.Outcome.CONFIRMED,"gw-9",2200L,null);
  var done=f.cashier.lookup(f.c(f.cashierA),f.id(p,"paymentId"));
  assertEquals("CONFIRMED",done.get("status"));assertEquals("SETTLED",f.invoice(inv).get("status"));
  assertEquals(1,f.gw.charges.get());assertEquals(4,f.count("m19_gateway_attempts"));
  f.balancedLedger();
 }

 @Test void gatewayDeclineAndNotFoundFreeTheBalanceAndCrashAfterProviderCallLeavesAResolvablePayment(){
  ready();Fx f=new Fx(true).configured();
  UUID inv=f.issuedInvoice();
  f.gw.nextCharge=new PaymentGateway.Result(PaymentGateway.Outcome.DECLINED,null,null,"declined");
  assertEquals("FAILED",f.pay(f.cashierA,inv,"CARDX",2200,"G-D","externalRef","s").get("status"));
  assertEquals(0L,((Number)f.invoice(inv).get("paidMinor")).longValue());
  // crash position: the process dies after the INITIATED row committed and the provider was called
  f.gw.crash=true;
  assertThrows(Error.class,()->f.pay(f.cashierA,inv,"CARDX",2200,"G-C","externalRef","s"));
  f.gw.crash=false;
  assertEquals("INITIATED",admin().queryForObject("SELECT status FROM medicuria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND business_key='G-C'",String.class,f.cell,f.fac));
  int charges=f.gw.charges.get();
  var replay=f.pay(f.cashierA,inv,"CARDX",2200,"G-C","externalRef","s");   // client retry after the lost response
  assertEquals("INITIATED",replay.get("status"));assertEquals(charges,f.gw.charges.get(),"retry must not call the provider again");
  code("amount_exceeds_balance",()->f.pay(f.cashierA,inv,"CARDX",1,"G-C2","externalRef","s"));
  f.gw.nextLookup=new PaymentGateway.Result(PaymentGateway.Outcome.NOT_FOUND,null,null,null);
  // NOT_FOUND under provider lag frees nothing: without a declared window the amount stays reserved
  assertEquals("UNKNOWN_PENDING_LOOKUP",f.cashier.lookup(f.c(f.cashierA),f.id(replay,"paymentId")).get("status"));
  code("amount_exceeds_balance",()->f.pay(f.cashierA,inv,"CARDX",1,"G-C3","externalRef","s"));
  f.gw.finalAfter=java.time.Duration.ofHours(1);    // still inside the provider's window
  assertEquals("UNKNOWN_PENDING_LOOKUP",f.cashier.lookup(f.c(f.cashierA),f.id(replay,"paymentId")).get("status"));
  f.gw.finalAfter=java.time.Duration.ZERO;          // window elapsed: NOT_FOUND is now authoritative
  assertEquals("FAILED",f.cashier.lookup(f.c(f.cashierA),f.id(replay,"paymentId")).get("status"));
  // balance is free again; a fresh business key charges normally
  f.gw.nextCharge=new PaymentGateway.Result(PaymentGateway.Outcome.CONFIRMED,"gw-ok",null,null);
  assertEquals("CONFIRMED",f.pay(f.cashierA,inv,"CARDX",2200,"G-OK","externalRef","s").get("status"));
  assertEquals("SETTLED",f.invoice(inv).get("status"));
 }

 @Test void refundNeedsIndependentApprovalCannotExceedPaymentAndReopensTheInvoice(){
  ready();Fx f=new Fx(false).configured();
  UUID inv=f.issuedInvoice();UUID shift=f.openShift(f.cashierA,0);
  var pay=f.pay(f.cashierA,inv,"CASH",2200,"R-1","receivedMinor",2200);UUID payId=f.id(pay,"paymentId");
  assertEquals("SETTLED",f.invoice(inv).get("status"));
  var rq=f.cashier.requestRefund(f.c(f.cashierA),payId,f.m("amountMinor",700,"reason","synthetic overcharge"));UUID rid=f.id(rq,"refundId");
  code("maker_checker_violation",()->f.cashier.decideRefund(f.c(new OperationWorkflow.Actor(f.cashierA.actor(),f.cell,f.fac,Set.of("m19:refund_approve"))),rid,f.m("decision","APPROVE")));
  code("invalid_state",()->f.cashier.settleRefund(f.c(f.cashierA),rid,f.m("settlementRef","payout-1")));
  // cumulative cap enforced by the database
  assertTrue(chain(assertThrows(Exception.class,()->f.cashier.requestRefund(f.c(f.cashierA),payId,f.m("amountMinor",1501,"reason","too much")))).contains("m19_refund_exceeds_payment"));
  f.cashier.decideRefund(f.c(f.supervisor),rid,f.m("decision","APPROVE","note","ok"));
  var settled=f.cashier.settleRefund(f.c(f.cashierA),rid,f.m("settlementRef","payout-1"));
  assertEquals("SETTLED",settled.get("status"));
  var d=f.invoice(inv);assertEquals("ISSUED",d.get("status"));assertEquals(1500L,((Number)d.get("paidMinor")).longValue());
  f.balancedLedger();
  // rejected refunds free their cap
  var rq2=f.cashier.requestRefund(f.c(f.cashierA),payId,f.m("amountMinor",1500,"reason","r"));
  f.cashier.decideRefund(f.c(f.supervisor),f.id(rq2,"refundId"),f.m("decision","REJECT"));
  var rq3=f.cashier.requestRefund(f.c(f.cashierA),payId,f.m("amountMinor",1500,"reason","r"));
  assertEquals("REQUESTED",rq3.get("status"));
  // expected cash falls by the cash refund
  assertEquals(1500L,((Number)f.cashier.shifts(f.cashierA,"OPEN").getFirst().get("expectedCashMinor")).longValue());
  // gateway-tender refunds fail closed
  Fx g=new Fx(true).configured();UUID gi=g.issuedInvoice();
  var gp=g.pay(g.cashierA,gi,"CARDX",2200,"R-G","externalRef","s");
  var gr=g.cashier.requestRefund(g.c(g.cashierA),g.id(gp,"paymentId"),g.m("amountMinor",10,"reason","r"));
  g.cashier.decideRefund(g.c(g.supervisor),g.id(gr,"refundId"),g.m("decision","APPROVE"));
  code("gateway_refund_not_configured",()->g.cashier.settleRefund(g.c(g.cashierA),g.id(gr,"refundId"),g.m("settlementRef","x")));
 }

 @Test void aCashRefundIsNeverMoreThanTheDrawerHolds(){
  ready();Fx f=new Fx(false).configured();
  UUID inv=f.issuedInvoice(),first=f.openShift(f.cashierA,0);
  UUID payId=f.id(f.pay(f.cashierA,inv,"CASH",2200,"DR-1","receivedMinor",2200),"paymentId");
  UUID rid=f.id(f.cashier.requestRefund(f.c(f.cashierA),payId,f.m("amountMinor",700,"reason","synthetic overcharge")),"refundId");
  f.cashier.decideRefund(f.c(f.supervisor),rid,f.m("decision","APPROVE"));
  f.cashier.closeShift(f.c(f.supervisor),first,f.m("countedCashMinor",2200));
  UUID small=f.openShift(f.cashierA,699);
  var cmd=f.c(f.cashierA);
  code("cash_exceeds_drawer",()->f.cashier.settleRefund(cmd,rid,f.m("settlementRef","p")));
  assertEquals(699L,expected(f,f.cashierA),"nothing left the drawer");
  f.cashier.closeShift(f.c(f.supervisor),small,f.m("countedCashMinor",699));f.openShift(f.cashierA,700);
  assertEquals("SETTLED",f.cashier.settleRefund(cmd,rid,f.m("settlementRef","p")).get("status"),"the refund stayed approved, and the drawer may be emptied to the last coin");
  assertEquals(0L,expected(f,f.cashierA));f.balancedLedger();
 }
 private static long expected(Fx f,OperationWorkflow.Actor cashier){
  return f.cashier.shifts(cashier,"OPEN").stream().filter(s->cashier.actor().equals(s.get("cashierId"))).map(s->((Number)s.get("expectedCashMinor")).longValue()).findFirst().orElseThrow();
 }
 @Test void cashRefundSettlesOnlyFromAnOpenDrawerInTheRefundCurrency(){
  ready();Fx f=new Fx(false).configured();f.cfg("currencies",f.m("code","XAF","minorDigits",0));
  UUID inv=f.issuedInvoice();UUID own=f.openShift(f.cashierA,500);
  UUID payId=f.id(f.pay(f.cashierA,inv,"CASH",2200,"CUR-1","receivedMinor",2200),"paymentId");
  UUID rid=f.id(f.cashier.requestRefund(f.c(f.cashierA),payId,f.m("amountMinor",700,"reason","synthetic overcharge")),"refundId");
  f.cashier.decideRefund(f.c(f.supervisor),rid,f.m("decision","APPROVE"));
  var other=f.actor("m19:cashier","m19:read");
  code("open_shift_required",()->f.cashier.settleRefund(f.c(other),rid,f.m("settlementRef","payout-1")));
  UUID foreign=f.id(f.cashier.openShift(f.c(other),f.m("currency","XAF","openingFloatMinor",1000)),"shiftId");
  long journals=f.count("m19_journals"),outbox=f.count("m19_outbox"),audit=f.count("m19_audit_events");
  var e=code("shift_currency_mismatch",()->f.cashier.settleRefund(f.c(other),rid,f.m("settlementRef","payout-1")));
  assertEquals(409,e.status());
  // nothing moved: refund, invoice, ledger, audit/outbox and both drawers are unchanged
  assertEquals("APPROVED",f.cashier.refunds(other,null).getFirst().get("status"));
  assertEquals("SETTLED",f.invoice(inv).get("status"));assertEquals(2200L,((Number)f.invoice(inv).get("paidMinor")).longValue());
  assertEquals(journals,f.count("m19_journals"));assertEquals(outbox,f.count("m19_outbox"));assertEquals(audit,f.count("m19_audit_events"));
  assertEquals(1000L,expected(f,other));assertEquals(2700L,expected(f,f.cashierA));
  // paid out once from the matching drawer; a replay of the same command pays nothing more
  Cmd cmd=f.c(f.cashierA);
  var first=f.cashier.settleRefund(cmd,rid,f.m("settlementRef","payout-1"));
  assertEquals(first,f.cashier.settleRefund(cmd,rid,f.m("settlementRef","payout-1")));
  assertEquals(journals+1,f.count("m19_journals"));f.balancedLedger();
  assertEquals(own,admin().queryForObject("SELECT shift_id FROM medicuria_operations.m19_refunds WHERE refund_id=?",UUID.class,rid));
  assertEquals(1000L,expected(f,other));assertEquals(2000L,expected(f,f.cashierA));
  // each drawer closes at zero variance in its own currency
  assertEquals(0L,((Number)f.cashier.closeShift(f.c(f.supervisor),foreign,f.m("countedCashMinor",1000)).get("varianceMinor")).longValue());
  assertEquals(0L,((Number)f.cashier.closeShift(f.c(f.supervisor),own,f.m("countedCashMinor",2000)).get("varianceMinor")).longValue());
 }

 @Test void refusedRefundSettlementCanBeRetriedWithTheSameCommandOnceTheRightDrawerIsOpen(){
  ready();Fx f=new Fx(false).configured();f.cfg("currencies",f.m("code","XAF","minorDigits",0));
  UUID inv=f.issuedInvoice();UUID own=f.openShift(f.cashierA,0);
  UUID payId=f.id(f.pay(f.cashierA,inv,"CASH",2200,"CUR-R","receivedMinor",2200),"paymentId");
  UUID rid=f.id(f.cashier.requestRefund(f.c(f.cashierA),payId,f.m("amountMinor",700,"reason","r")),"refundId");
  f.cashier.decideRefund(f.c(f.supervisor),rid,f.m("decision","APPROVE"));
  f.cashier.closeShift(f.c(f.supervisor),own,f.m("countedCashMinor",2200));
  UUID xaf=f.id(f.cashier.openShift(f.c(f.cashierA),f.m("currency","XAF","openingFloatMinor",1000)),"shiftId");
  Cmd cmd=f.c(f.cashierA);
  code("shift_currency_mismatch",()->f.cashier.settleRefund(cmd,rid,f.m("settlementRef","p")));
  f.cashier.closeShift(f.c(f.supervisor),xaf,f.m("countedCashMinor",1000));
  f.openShift(f.cashierA,900);
  assertEquals("SETTLED",f.cashier.settleRefund(cmd,rid,f.m("settlementRef","p")).get("status"));
  assertEquals(200L,expected(f,f.cashierA));
 }

 @Test void cashReceiptIsRefusedByADrawerInAnotherCurrencyAndANonCashRefundNeedsNoDrawer(){
  ready();Fx f=new Fx(false).configured();f.cfg("currencies",f.m("code","XAF","minorDigits",0));
  UUID inv=f.issuedInvoice();
  f.cashier.openShift(f.c(f.cashierA),f.m("currency","XAF","openingFloatMinor",1000));
  code("shift_currency_mismatch",()->f.pay(f.cashierA,inv,"CASH",1100,"CUR-2","receivedMinor",1100));
  assertEquals(0,f.count("m19_payments"));assertEquals(1000L,expected(f,f.cashierA));
  UUID payId=f.id(f.pay(f.cashierA,inv,"BANK",1100,"CUR-3","externalRef","transfer-1"),"paymentId");
  UUID rid=f.id(f.cashier.requestRefund(f.c(f.cashierA),payId,f.m("amountMinor",100,"reason","r")),"refundId");
  f.cashier.decideRefund(f.c(f.supervisor),rid,f.m("decision","APPROVE"));
  assertEquals("SETTLED",f.cashier.settleRefund(f.c(f.cashierA),rid,f.m("settlementRef","t")).get("status"));
  assertNull(admin().queryForObject("SELECT shift_id FROM medicuria_operations.m19_refunds WHERE refund_id=?",UUID.class,rid));
  assertEquals(1000L,expected(f,f.cashierA));
 }

 /** The database refuses the same postings for the restricted runtime role even if the service is bypassed. */
 @Test void databaseRefusesCashAgainstAWrongClosedForeignOrMissingDrawer(){
  ready();Fx f=new Fx(false).configured();f.cfg("currencies",f.m("code","XAF","minorDigits",0));
  UUID inv=f.issuedInvoice();UUID own=f.openShift(f.cashierA,0);
  UUID payId=f.id(f.pay(f.cashierA,inv,"CASH",1100,"CUR-4","receivedMinor",1100),"paymentId");
  UUID rid=f.id(f.cashier.requestRefund(f.c(f.cashierA),payId,f.m("amountMinor",700,"reason","r")),"refundId");
  f.cashier.decideRefund(f.c(f.supervisor),rid,f.m("decision","APPROVE"));
  var other=f.actor("m19:cashier","m19:read");
  UUID xaf=f.id(f.cashier.openShift(f.c(other),f.m("currency","XAF","openingFloatMinor",1000)),"shiftId");
  java.util.function.BiFunction<UUID,OperationWorkflow.Actor,String> settle=(shift,by)->chain(assertThrows(Exception.class,()->f.core.scoped(by,()->f.core.jdbc.update(
   "UPDATE medicuria_operations.m19_refunds SET status='SETTLED',shift_id=?,settled_by=?,settled_at=clock_timestamp(),settlement_ref='x',version=version+1 WHERE cell_id=? AND facility_id=? AND refund_id=?",shift,by.actor(),f.cell,f.fac,rid))));
  java.util.function.BiFunction<UUID,OperationWorkflow.Actor,String> receive=(shift,by)->chain(assertThrows(Exception.class,()->f.core.scoped(by,()->f.core.jdbc.update(
   "INSERT INTO medicuria_operations.m19_payments(cell_id,facility_id,payment_id,invoice_id,shift_id,tender_code,amount_minor,currency,received_minor,business_key,status,created_by) VALUES(?,?,?,?,?,'CASH',5,'XTS',5,?,'INITIATED',?)",
   f.cell,f.fac,UUID.randomUUID(),inv,shift,"raw-"+UUID.randomUUID(),by.actor()))));
  assertEquals("medicuria_operations_runtime",f.core.scoped(other,()->f.core.jdbc.queryForObject("SELECT current_user::text",String.class)));
  for(var post:List.of(settle,receive)){
   String foreign=post.apply(xaf,other),none=post.apply(null,other),notMine=post.apply(own,other);
   assertTrue(foreign.contains("m19_cash_drawer_currency_mismatch"),foreign);
   assertTrue(none.contains("m19_cash_drawer_required"),none);
   assertTrue(notMine.contains("m19_cash_drawer_required"),notMine);
  }
  f.cashier.closeShift(f.c(f.supervisor),own,f.m("countedCashMinor",1100));
  for(var post:List.of(settle,receive))assertTrue(post.apply(own,f.cashierA).contains("m19_cash_drawer_required"));
  assertEquals("APPROVED",f.cashier.refunds(other,null).getFirst().get("status"));
 }

 /** A refund booked on a foreign-currency drawer before V150 is not counted as that drawer's cash at close-out. */
 @Test void closeOutIgnoresAnOlderRefundBookedInAnotherCurrency(){
  ready();Fx f=new Fx(false).configured();f.cfg("currencies",f.m("code","XAF","minorDigits",0));
  UUID inv=f.issuedInvoice();f.openShift(f.cashierA,0);
  UUID payId=f.id(f.pay(f.cashierA,inv,"CASH",2200,"CUR-L","receivedMinor",2200),"paymentId");
  UUID rid=f.id(f.cashier.requestRefund(f.c(f.cashierA),payId,f.m("amountMinor",700,"reason","r")),"refundId");
  f.cashier.decideRefund(f.c(f.supervisor),rid,f.m("decision","APPROVE"));
  f.cashier.settleRefund(f.c(f.cashierA),rid,f.m("settlementRef","p"));
  var other=f.actor("m19:cashier","m19:read");
  UUID xaf=f.id(f.cashier.openShift(f.c(other),f.m("currency","XAF","openingFloatMinor",1000)),"shiftId");
  // synthetic pre-V150 row: only an administrator with triggers off can still produce it
  admin().execute("DO $$ BEGIN SET LOCAL session_replication_role=replica; UPDATE medicuria_operations.m19_refunds SET shift_id='"+xaf+"' WHERE refund_id='"+rid+"'; END $$");
  assertEquals(1000L,expected(f,other));
  assertEquals(0L,((Number)f.cashier.closeShift(f.c(f.supervisor),xaf,f.m("countedCashMinor",1000)).get("varianceMinor")).longValue());
 }

 /** A close-out in progress and a cash refund cannot both win: the refund waits, then is refused because the drawer is closed. */
 @Test void cashRefundCannotSlipIntoADrawerThatIsBeingClosed() throws Exception{
  ready();Fx f=new Fx(false).configured();
  UUID inv=f.issuedInvoice();UUID own=f.openShift(f.cashierA,0);
  UUID payId=f.id(f.pay(f.cashierA,inv,"CASH",2200,"CUR-5","receivedMinor",2200),"paymentId");
  UUID rid=f.id(f.cashier.requestRefund(f.c(f.cashierA),payId,f.m("amountMinor",700,"reason","r")),"refundId");
  f.cashier.decideRefund(f.c(f.supervisor),rid,f.m("decision","APPROVE"));
  ExecutorService ex=Executors.newSingleThreadExecutor();
  try{
   List<Future<?>> refund=new ArrayList<>();
   f.core.scoped(f.supervisor,()->{
    f.cashier.closeShift(f.c(f.supervisor),own,f.m("countedCashMinor",2200));   // joins this transaction, still uncommitted
    refund.add(ex.submit(()->f.cashier.settleRefund(f.c(f.cashierA),rid,f.m("settlementRef","late"))));
    assertThrows(TimeoutException.class,()->refund.getFirst().get(1500,TimeUnit.MILLISECONDS));
    return 0;
   });
   var failed=assertThrows(ExecutionException.class,()->refund.getFirst().get(20,TimeUnit.SECONDS));
   assertTrue(failed.getCause().getMessage().startsWith("open_shift_required"),chain(failed));
  }finally{ex.shutdownNow();}
  assertEquals("APPROVED",f.cashier.refunds(f.cashierA,null).getFirst().get("status"));
 }

 /** Setting discount_needs_second_person = 0 (V1660): one person asks and decides, the audit says so, and a later refusal leaves the applied discount alone. */
 @Test void onePersonMayDecideADiscountOnlyWhenTheHospitalAllowsIt(){
  ready();Fx f=new Fx(false).configured();UUID acct=f.account();
  UUID id=f.id(f.billing.capture(f.c(f.clerk),f.m("accountId",acct.toString(),"chargeCode","CC1","quantity",1,"sourceKind","ORDER","sourceRef","one-1")),"chargeId");
  var same=new OperationWorkflow.Actor(f.clerk.actor(),f.cell,f.fac,Set.of("m19:discount_approve","m19:read"));
  f.billing.requestDiscount(f.c(f.clerk),id,f.m("discountMinor",300,"basisRef","TEST-POLICY"));
  code("maker_checker_violation",()->f.billing.decideDiscount(f.c(same),id,f.m("decision","APPROVE")));
  assertEquals(false,f.billing.pendingDiscounts(same).getFirst().get("ownDecisionAllowed"));
  // The database refuses it too while the setting is 1, whatever stamp the writer sends.
  assertTrue(chain(assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.m19_charges SET discount_request_status='REJECTED',discount_decided_by=discount_requested_by,discount_decided_at=now(),"+
   "discount_single_person_allowed=true,version=version+1 WHERE charge_id=?",id))).contains("m19_charge_discount_independent"));
  // The choice of another facility changes nothing here.
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M19','discount_needs_second_person','0'::jsonb,?)",f.cell,UUID.randomUUID(),UUID.randomUUID());
  code("maker_checker_violation",()->f.billing.decideDiscount(f.c(same),id,f.m("decision","APPROVE")));
  f.setting("discount_needs_second_person",0);
  assertEquals(true,f.billing.pendingDiscounts(same).getFirst().get("ownDecisionAllowed"));
  var c=f.c(same);assertEquals(700L,((Number)f.billing.decideDiscount(c,id,f.m("decision","APPROVE")).get("netMinor")).longValue());
  f.billing.decideDiscount(c,id,f.m("decision","APPROVE"));
  String alone="SELECT count(*) FROM medicuria_operations.m19_audit_events WHERE entity_id=? AND action='DISCOUNT_DECIDED_WITHOUT_SECOND_PERSON'";
  assertEquals(1L,admin().queryForObject(alone,Long.class,id),"one line, also after a retry");
  f.setting("discount_needs_second_person",1);
  f.billing.requestDiscount(f.c(f.clerk),id,f.m("discountMinor",400,"basisRef","TEST-POLICY"));
  f.billing.decideDiscount(f.c(f.discounter),id,f.m("decision","REJECT","note","not in policy"));
  f.billing.post(f.c(f.clerk),id,f.m());
  assertEquals(700L,admin().queryForObject("SELECT net_minor FROM medicuria_operations.m19_charges WHERE charge_id=?",Long.class,id));
  assertEquals(1L,admin().queryForObject(alone,Long.class,id));
 }

 @Test void chargeReversalInvoiceCancellationDiscountAndZeroValueRules(){
  ready();Fx f=new Fx(false).configured();
  UUID acct=f.account();
  code("zero_value_charge",()->f.billing.capture(f.c(f.clerk),f.m("accountId",acct.toString(),"chargeCode","CC0","quantity",1,"sourceKind","ORDER","sourceRef","z")));
  var ch=f.billing.capture(f.c(f.clerk),f.m("accountId",acct.toString(),"chargeCode","CC1","quantity",1,"sourceKind","ORDER","sourceRef","d1"));UUID id=f.id(ch,"chargeId");
  // a discount is requested by one person and decided by another (V444)
  code("no_discount_request",()->f.billing.decideDiscount(f.c(f.discounter),id,f.m("decision","APPROVE")));
  code("discount_exceeds_charge",()->f.billing.requestDiscount(f.c(f.clerk),id,f.m("discountMinor",1000,"basisRef","TEST-POLICY")));
  // the permission check refuses with the shared WorkflowViolation (Actor.require), not a BillingException
  assertEquals("capability_denied",assertThrows(org.medicuria.operations.domain.WorkflowViolation.class,
   ()->f.billing.requestDiscount(f.c(f.discounter),id,f.m("discountMinor",100,"basisRef","TEST-POLICY"))).getMessage());
  f.billing.requestDiscount(f.c(f.clerk),id,f.m("discountMinor",300,"basisRef","TEST-POLICY"));
  code("discount_already_requested",()->f.billing.requestDiscount(f.c(f.clerk),id,f.m("discountMinor",200,"basisRef","TEST-POLICY")));
  code("discount_decision_pending",()->f.billing.post(f.c(f.clerk),id,f.m()));
  var selfDisc=new OperationWorkflow.Actor(f.clerk.actor(),f.cell,f.fac,Set.of("m19:discount_approve"));
  code("maker_checker_violation",()->f.billing.decideDiscount(f.c(selfDisc),id,f.m("decision","APPROVE")));
  code("reason_required",()->f.billing.decideDiscount(f.c(f.discounter),id,f.m("decision","REJECT")));
  f.billing.decideDiscount(f.c(f.discounter),id,f.m("decision","REJECT","note","not in policy"));
  assertEquals(1000L,((Number)admin().queryForObject("SELECT net_minor FROM medicuria_operations.m19_charges WHERE charge_id=?",Long.class,id)).longValue());
  // no discount can be written straight to the row without an approved request
  assertTrue(chain(assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.m19_charges SET discount_minor=5,discount_basis_ref='x',discount_approved_by=gen_random_uuid(),net_minor=net_minor-5,tax_minor=((net_minor-5)*COALESCE(tax_rate_bp,0)+5000)/10000,version=version+1 WHERE charge_id=?",id))).contains("m19_charge_discount_needs_request"));
  f.billing.requestDiscount(f.c(f.clerk),id,f.m("discountMinor",200,"basisRef","TEST-POLICY"));
  assertEquals(1,f.billing.pendingDiscounts(f.discounter).size());
  // Approvals shows who asked: the staff reference of the requester travels with the request.
  assertEquals(String.valueOf(f.clerk.actor()),String.valueOf(f.billing.pendingDiscounts(f.discounter).getFirst().get("requestedBy")));
  var d=f.billing.decideDiscount(f.c(f.discounter),id,f.m("decision","APPROVE"));
  assertEquals(800L,((Number)d.get("netMinor")).longValue());assertEquals(80L,((Number)d.get("taxMinor")).longValue());
  assertEquals(0,f.billing.pendingDiscounts(f.discounter).size());
  // a charge that is only calculated can be taken back (V1330): once, for good, and without a journal because it never reached the ledger
  UUID early=f.id(f.billing.capture(f.c(f.clerk),f.m("accountId",acct.toString(),"chargeCode","CC1","quantity",1,"sourceKind","ORDER","sourceRef","d2")),"chargeId");
  assertEquals("REVERSED",f.billing.reverseCharge(f.c(f.clerk),early,f.m("reason","entered in error")).get("status"));
  assertEquals(0,f.count("m19_journals"));
  code("invalid_state",()->f.billing.reverseCharge(f.c(f.clerk),early,f.m("reason","again")));
  code("invalid_state",()->f.billing.post(f.c(f.clerk),early,f.m()));
  f.billing.post(f.c(f.clerk),id,f.m());
  assertTrue(chain(assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.m19_charges SET unit_price_minor=1 WHERE charge_id=?",id))).contains("m19_charge_frozen"));
  f.billing.reverseCharge(f.c(f.clerk),id,f.m("reason","entered in error"));
  assertEquals(2,f.count("m19_journals"));f.balancedLedger();
  Map<String,Object> net=admin().queryForMap("SELECT sum(debit_minor) d,sum(credit_minor) c FROM medicuria_operations.m19_journal_lines l WHERE cell_id=? AND facility_id=? AND account_code='A_AR'",f.cell,f.fac);
  assertEquals(net.get("d"),net.get("c"));   // receivable fully reversed
  code("invalid_state",()->f.billing.post(f.c(f.clerk),id,f.m()));
  // cancel: a draft returns its charges to POSTED
  UUID c2=f.postedCharge(acct,"CC2",1);UUID inv=f.id(f.billing.draftInvoice(f.c(f.clerk),acct),"invoiceId");
  f.postedCharge(acct,"CC2",2);
  code("draft_invoice_exists",()->f.billing.draftInvoice(f.c(f.clerk),acct));
  f.billing.cancelInvoice(f.c(f.issuer),inv,f.m("reason","drafted in error"));
  assertEquals("POSTED",admin().queryForObject("SELECT status FROM medicuria_operations.m19_charges WHERE charge_id=?",String.class,c2));
  UUID inv2=f.id(f.billing.draftInvoice(f.c(f.clerk),acct),"invoiceId");f.billing.issueInvoice(f.c(f.issuer),inv2,f.m());
  assertEquals(1L,((Number)f.invoice(inv2).get("invoiceNumber")).longValue(),"cancelled drafts consume no number");
 }

 @Test void disputesNeedAnIndependentResolver(){
  ready();Fx f=new Fx(false).configured();UUID inv=f.issuedInvoice();
  UUID acct2=f.account();f.postedCharge(acct2,"CC2",1);
  UUID draftInv=f.id(f.billing.draftInvoice(f.c(f.clerk),acct2),"invoiceId");
  code("invalid_state",()->f.billing.raiseDispute(f.c(f.clerk),draftInv,f.m("reason","x")));
  var d=f.billing.raiseDispute(f.c(f.clerk),inv,f.m("reason","amount questioned"));UUID did=f.id(d,"disputeId");
  assertEquals(true,f.invoice(inv).get("disputeOpen"));
  code("dispute_already_open",()->f.billing.raiseDispute(f.c(f.clerk),inv,f.m("reason","again")));
  var self=new OperationWorkflow.Actor(f.clerk.actor(),f.cell,f.fac,Set.of("m19:dispute_resolve"));
  code("maker_checker_violation",()->f.billing.resolveDispute(f.c(self),did,f.m("outcome","REJECTED","resolutionRef","R1")));
  assertEquals("REJECTED",f.billing.resolveDispute(f.c(f.issuer),did,f.m("outcome","REJECTED","resolutionRef","R1")).get("status"));
  assertEquals(false,f.invoice(inv).get("disputeOpen"));
 }

 @Test void payerLedgerPortForM20(){
  ready();Fx f=new Fx(false).configured();UUID inv=f.issuedInvoice();f.openShift(f.cashierA,0);
  assertThrows(WorkflowViolation.class,()->f.billing.allocatePayerShare(f.c(f.cashierA),inv,"payer-1","claim-1",1000,"AL-1"));
  UUID acct3=f.account();f.postedCharge(acct3,"CC2",1);
  UUID draftOnly=f.id(f.billing.draftInvoice(f.c(f.clerk),acct3),"invoiceId");
  code("invoice_not_issued",()->f.billing.allocatePayerShare(f.c(f.payer),draftOnly,"payer-1",null,10,"AL-D"));
  var bk="AL-1";Cmd c1=f.c(f.payer);
  var a1=f.billing.allocatePayerShare(c1,inv,"payer-1","claim-1",1000,bk);
  assertEquals("ALLOCATED",a1.status());
  // lost-response retry (new command id, same business key) returns the same allocation; no second ledger entry
  var a1b=f.billing.allocatePayerShare(f.c(f.payer),inv,"payer-1","claim-1",1000,bk);
  assertEquals(a1.allocationId(),a1b.allocationId());assertEquals(1,f.count("m19_payer_allocations"));
  code("idempotency_collision",()->f.billing.allocatePayerShare(f.c(f.payer),inv,"payer-1","claim-1",999,bk));
  code("allocation_exceeds_balance",()->f.billing.allocatePayerShare(f.c(f.payer),inv,"payer-1",null,1300,"AL-2"));
  assertEquals(1200L,f.billing.invoice(f.payer,inv).patientDueMinor());
  code("amount_exceeds_balance",()->f.pay(f.cashierA,inv,"CASH",1201,"P-1","receivedMinor",1201));
  assertEquals("CONFIRMED",f.pay(f.cashierA,inv,"CASH",1200,"P-2","receivedMinor",1200).get("status"));
  assertEquals("ISSUED",f.invoice(inv).get("status"));       // payer share still outstanding
  var s=f.billing.settlePayerShare(f.c(f.payer),a1.allocationId(),"remittance-1");
  assertEquals("SETTLED",s.status());
  assertEquals("SETTLED",f.invoice(inv).get("status"));
  code("invalid_state",()->f.billing.settlePayerShare(f.c(f.payer),a1.allocationId(),"remittance-2"));
  f.balancedLedger();
  assertEquals(1,f.billing.allocationsForInvoice(f.payer,inv).size());
  var view=f.billing.invoice(f.payer,inv);assertEquals(2200L,view.totalMinor());assertEquals(1000L,view.payerSettledMinor());assertEquals("SETTLED",view.status());
  // release path on another invoice
  UUID inv2=f.issuedInvoice();
  var r=f.billing.allocatePayerShare(f.c(f.payer),inv2,"payer-2",null,500,"AL-3");
  assertEquals("RELEASED",f.billing.releasePayerShare(f.c(f.payer),r.allocationId(),"claim denied").status());
  assertEquals(2200L,f.billing.invoice(f.payer,inv2).patientDueMinor());
  code("posting_account_not_configured",()->{
   Fx g=new Fx(false);g.cfg("currencies",g.m("code","XTS","minorDigits",2));
   UUID gi=g.id(g.billing.openAccount(g.c(g.clerk),g.m("patientRef",UUID.randomUUID().toString(),"currency","XTS")),"accountId");
   g.core.scoped(g.payer,()->g.core.systemAccount(g.payer,"PAYER_RECEIVABLE"));
  });
  assertNotNull(draftOnly);
 }

 @Test void ledgerIsAppendOnlyBalancedAndScopedByForceRls(){
  ready();Fx f=new Fx(false).configured();UUID inv=f.issuedInvoice();
  assertTrue(chain(assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.m19_journal_lines SET debit_minor=debit_minor+1 WHERE cell_id=?",f.cell))).contains("m19_append_only_record"));
  assertTrue(chain(assertThrows(Exception.class,()->admin().update("DELETE FROM medicuria_operations.m19_journals WHERE cell_id=?",f.cell))).contains("m19_append_only_record"));
  assertTrue(chain(assertThrows(Exception.class,()->admin().execute("TRUNCATE medicuria_operations.m19_journals CASCADE"))).contains("m19_append_only_record"));
  // an unbalanced journal committed through the restricted runtime role is rejected at commit
  JdbcTemplate rt=new JdbcTemplate(shared);TransactionTemplate tx=new TransactionTemplate(new DataSourceTransactionManager(shared));
  Exception ex=assertThrows(Exception.class,()->tx.executeWithoutResult(s->{
   rt.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,f.cell.toString());
   rt.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,f.fac.toString());
   UUID j=UUID.randomUUID();
   rt.update("INSERT INTO medicuria_operations.m19_journals(cell_id,facility_id,journal_id,kind,source_type,source_id,currency,posted_by) VALUES(?,?,?,'CHARGE_POST','CHARGE',?,'XTS',?)",f.cell,f.fac,j,UUID.randomUUID(),UUID.randomUUID());
   rt.update("INSERT INTO medicuria_operations.m19_journal_lines(cell_id,facility_id,journal_id,line_no,account_code,debit_minor,credit_minor) VALUES(?,?,?,1,'A_AR',100,0)",f.cell,f.fac,j);
   rt.update("INSERT INTO medicuria_operations.m19_journal_lines(cell_id,facility_id,journal_id,line_no,account_code,debit_minor,credit_minor) VALUES(?,?,?,2,'A_REV',0,99)",f.cell,f.fac,j);
  }));
  assertTrue(chain(ex).contains("m19_journal_unbalanced"),chain(ex));
  // lines cannot be appended to an already-committed journal
  UUID existing=admin().queryForObject("SELECT journal_id FROM medicuria_operations.m19_journals WHERE cell_id=? LIMIT 1",UUID.class,f.cell);
  Exception ex2=assertThrows(Exception.class,()->tx.executeWithoutResult(s->{
   rt.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,f.cell.toString());
   rt.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,f.fac.toString());
   rt.update("INSERT INTO medicuria_operations.m19_journal_lines(cell_id,facility_id,journal_id,line_no,account_code,debit_minor,credit_minor) VALUES(?,?,?,9,'A_AR',5,0)",f.cell,f.fac,existing);
  }));
  assertTrue(chain(ex2).contains("m19_journal_closed"),chain(ex2));
  // no scope => no rows; another facility sees nothing
  assertEquals(0L,rt.queryForObject("SELECT count(*) FROM medicuria_operations.m19_invoices",Long.class));
  Fx other=new Fx(false);
  OperationWorkflow.Actor spy=new OperationWorkflow.Actor(UUID.randomUUID(),f.cell,UUID.randomUUID(),Set.of("m19:read"));
  assertTrue(f.billing.invoices(spy,null,50).isEmpty());
  assertEquals(1,f.billing.invoices(f.clerk,null,50).size());
  assertEquals(0L,admin().queryForObject("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_operations' AND c.relname LIKE 'm19\\_%' AND c.relkind='r' AND NOT(c.relrowsecurity AND c.relforcerowsecurity)",Long.class));
  // 61 M19 tables (V1410 added m19_expense_signatures; since 23 December also V1392 to V1396: who opened a bill, night releases, the agreed insurer share; V1320 added m19_deposit_verifications, V1325 m19_discharge_releases, V1326 m19_correction_requests) since the round-2/3 billing additions (expenses, deposits, folios, prints, ...), V1277 m19_arrival_payment_intents and V1279 m19_patient_arrivals; every one is FORCE RLS (checked above)
  assertEquals(61L,admin().queryForObject("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_operations' AND c.relname LIKE 'm19\\_%' AND c.relkind='r'",Long.class));
  assertNotNull(other);assertNotNull(inv);
  // the runtime role neither owns objects nor bypasses RLS
  assertEquals(Boolean.FALSE,admin().queryForObject("SELECT rolbypassrls OR rolsuper FROM pg_roles WHERE rolname='medicuria_operations_runtime'",Boolean.class));
 }

 @Test void auditAndOutboxRollBackWithTheFailedStateChange(){
  ready();Fx f=new Fx(false).configured();
  long before=f.count("m19_audit_events");
  assertThrows(IllegalStateException.class,()->f.core.command(f.c(f.clerk),"a".repeat(64),()->{
   f.core.event(f.c(f.clerk),"CHARGE",UUID.randomUUID(),"X",null,"X","m19.test",Map.of());
   throw new IllegalStateException("boom");
  }));
  assertEquals(before,f.count("m19_audit_events"));
  // a post whose journal cannot balance never leaves a half-posted charge
  UUID acct=f.account();
  var ch=f.billing.capture(f.c(f.clerk),f.m("accountId",acct.toString(),"chargeCode","CC1","quantity",1,"sourceKind","ORDER","sourceRef","atomic"));
  admin().execute("ALTER TABLE medicuria_operations.m19_system_accounts DISABLE TRIGGER m19_system_accounts_guard");
  try{
   admin().update("UPDATE medicuria_operations.m19_system_accounts SET status='RETIRED',retired_at=now() WHERE cell_id=? AND facility_id=? AND role='TAX_PAYABLE'",f.cell,f.fac);
   code("posting_account_not_configured",()->f.billing.post(f.c(f.clerk),f.id(ch,"chargeId"),f.m()));
  }finally{admin().execute("ALTER TABLE medicuria_operations.m19_system_accounts ENABLE TRIGGER m19_system_accounts_guard");}
  assertEquals("CALCULATED",admin().queryForObject("SELECT status FROM medicuria_operations.m19_charges WHERE charge_id=?",String.class,f.id(ch,"chargeId")));
  assertEquals(0,f.count("m19_journals"));
 }

 /** An acting director decides about money only on the days of the delegation; on the other days they read. */
 @Test void anActingDirectorDecidesAboutMoneyOnlyOnTheirDays(){
  ready();
  UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),acting=UUID.randomUUID(),director=UUID.randomUUID();JdbcTemplate ad=admin();
  ad.update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
   "VALUES(?,?,?,1,ARRAY['m19:read','m19:price_approve','gov:acting'],true,now()-interval '1 hour',now()+interval '1 hour',now()+interval '1 hour',?,'TEST-ROSTER')",cell,fac,acting,director);
  BillingAdmission adm=new BillingAdmission(new JdbcTemplate(shared),new DataSourceTransactionManager(shared));
  Jwt jwt=Jwt.withTokenValue("t").header("alg","none").subject(acting.toString()).claim("medicuria_cell",cell.toString()).claim("medicuria_facility",fac.toString())
   .claim("medicuria_permissions",List.of("m19:read","m19:price_approve")).claim("medicuria_grant_expires",Instant.now().getEpochSecond()+300).claim("medicuria_grant_revision",1L).build();
  assertEquals(Set.of("m19:read"),adm.requireAuthoritativeGrant(jwt).permissions(),"not named: reading only, although the token leaves out gov:acting");
  ad.update("INSERT INTO medicuria_operations.gov_delegations(cell_id,facility_id,delegation_id,delegate_id,starts_on,ends_on,created_by) VALUES(?,?,?,?,current_date-1,current_date+1,?)",cell,fac,UUID.randomUUID(),acting,director);
  assertEquals(Set.of("m19:read","m19:price_approve"),adm.requireAuthoritativeGrant(jwt).permissions());
  ad.update("UPDATE medicuria_operations.workforce_grants SET permissions=ARRAY['m19:read','m19:price_approve','gov:acting','gov:director'] WHERE cell_id=? AND actor_id=?",cell,acting);
  ad.update("UPDATE medicuria_operations.gov_delegations SET state='ENDED',ended_by=?,ended_at=now(),version=version+1 WHERE cell_id=?",director,cell);
  assertEquals(Set.of("m19:read","m19:price_approve"),adm.requireAuthoritativeGrant(jwt).permissions(),"the director by office is not limited");
 }
 @Test void admissionAcceptsOnlyCurrentM19WorkforceGrants(){
  ready();
  UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),user=UUID.randomUUID(),approver=UUID.randomUUID();
  JdbcTemplate ad=admin();
  ad.update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
   "VALUES(?,?,?,3,ARRAY['m19:read','m19:cashier'],true,now()-interval '1 hour',now()+interval '1 hour',now()+interval '1 hour',?,'TEST-ROSTER')",cell,fac,user,approver);
  BillingAdmission adm=new BillingAdmission(new JdbcTemplate(shared),new DataSourceTransactionManager(shared));
  java.util.function.BiFunction<List<String>,Long,Jwt> jwt=(perms,rev)->Jwt.withTokenValue("t").header("alg","none").subject(user.toString())
   .claim("medicuria_cell",cell.toString()).claim("medicuria_facility",fac.toString()).claim("medicuria_permissions",perms)
   .claim("medicuria_grant_expires",Instant.now().getEpochSecond()+300).claim("medicuria_grant_revision",rev).build();
  OperationWorkflow.Actor a=adm.requireAuthoritativeGrant(jwt.apply(List.of("m19:read"),3L));
  assertEquals(user,a.actor());assertEquals(Set.of("m19:read"),a.permissions());
  assertEquals("workforce_grant_not_current",assertThrows(WorkflowViolation.class,()->adm.requireAuthoritativeGrant(jwt.apply(List.of("m19:read"),2L))).getMessage());
  assertEquals("workforce_grant_not_current",assertThrows(WorkflowViolation.class,()->adm.requireAuthoritativeGrant(jwt.apply(List.of("m19:read","m19:issue"),3L))).getMessage());
  assertEquals("grant_denied",assertThrows(WorkflowViolation.class,()->adm.requireAuthoritativeGrant(jwt.apply(List.of("m21:read"),3L))).getMessage());
  ad.update("UPDATE medicuria_operations.workforce_grants SET permissions=ARRAY['m19:read','m21:read'] WHERE cell_id=? AND actor_id=?",cell,user);
  assertEquals(Set.of("m19:read"),adm.requireAuthoritativeGrant(jwt.apply(List.of("m19:read","m21:read"),3L)).permissions(),"M19 keeps only its own grants");
  org.medicuria.operations.WorkforceAdmission ops=new org.medicuria.operations.WorkforceAdmission(new JdbcTemplate(shared),new DataSourceTransactionManager(shared));
  assertEquals(Set.of("m21:read"),ops.requireAuthoritativeGrant(jwt.apply(List.of("m19:read","m21:read"),3L)).permissions(),"operations keeps only its own grants");
  assertEquals("grant_denied",assertThrows(WorkflowViolation.class,()->ops.requireAuthoritativeGrant(jwt.apply(List.of("m19:read"),3L))).getMessage(),"nothing this path owns");
  assertEquals("grant_denied",assertThrows(WorkflowViolation.class,()->adm.requireAuthoritativeGrant(jwt.apply(List.of("m19:read","ADMIN"),3L))).getMessage(),"malformed grant still rejects");
  ad.update("UPDATE medicuria_operations.workforce_grants SET permissions=ARRAY['m19:read','m19:cashier'] WHERE cell_id=? AND actor_id=?",cell,user);
  ad.update("UPDATE medicuria_operations.workforce_grants SET active=false WHERE cell_id=? AND actor_id=?",cell,user);
  assertEquals("workforce_grant_not_current",assertThrows(WorkflowViolation.class,()->adm.requireAuthoritativeGrant(jwt.apply(List.of("m19:read"),3L))).getMessage());
 }
}
