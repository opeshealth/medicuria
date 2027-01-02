package org.medicuria.operations.billing;

import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.OperationWorkflow;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Two people at the same bill at the same moment, on real PostgreSQL: a bill is never paid twice, a payment is never given back for more than
 * it was, and an approved refund leaves one drawer once. Synthetic fixtures only.
 */
final class MoneyAtTheSameTimePgTest {
 private final BillingPgTest host=new BillingPgTest();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}

 /** Starts both at one signal and returns what each ended with: its answer, or the exception that refused it. */
 private static List<Object> together(Callable<?> one,Callable<?> two)throws Exception{
  var start=new CyclicBarrier(2);
  try(ExecutorService ex=Executors.newFixedThreadPool(2)){
   List<Future<Object>> running=new ArrayList<>();
   for(Callable<?> work:List.of(one,two))running.add(ex.submit(()->{
    start.await(20,TimeUnit.SECONDS);
    try{return work.call();}catch(Exception refused){return refused;}
   }));
   return List.of(running.get(0).get(60,TimeUnit.SECONDS),running.get(1).get(60,TimeUnit.SECONDS));
  }
 }
 private static String words(Throwable e){var b=new StringBuilder();for(Throwable t=e;t!=null;t=t.getCause())b.append(t.getMessage()).append(" | ");return b.toString();}
 /** Exactly one was done; the other was refused with one of these words. */
 private static void oneWins(List<Object> ends,String...refusals){
  var refused=ends.stream().filter(Exception.class::isInstance).map(Exception.class::cast).toList();
  assertEquals(1,refused.size(),"one is done and one is refused: "+ends);
  String said=words(refused.getFirst());
  assertTrue(Arrays.stream(refusals).anyMatch(said::contains),"refused for another reason: "+said);
 }
 private long sum(BillingPgTest.Fx f,String table,String status){
  return host.admin().queryForObject("SELECT COALESCE(sum(amount_minor),0) FROM medicuria_operations."+table+" WHERE cell_id=? AND facility_id=? AND status=?",Long.class,f.cell,f.fac,status);
 }
 private static long paid(BillingPgTest.Fx f,UUID invoice){return ((Number)f.invoice(invoice).get("paidMinor")).longValue();}

 @Test void twoCashiersTakingTheSameBillTakeTheMoneyOnce()throws Exception{
  ready();var f=host.new Fx(false).configured();
  OperationWorkflow.Actor second=f.actor("m19:cashier","m19:read");
  f.openShift(f.cashierA,0);f.openShift(second,0);
  for(int round=0;round<5;round++){
   UUID bill=f.issuedInvoice();String key="same-bill-"+round;
   oneWins(together(()->f.pay(f.cashierA,bill,"CASH",2200,key+"-a","receivedMinor",2200),()->f.pay(second,bill,"CASH",2200,key+"-b","receivedMinor",2200)),
    "invoice_not_issued","amount_exceeds_balance");
   assertEquals(2200L,paid(f,bill));
   assertEquals(2200L*(round+1),sum(f,"m19_payments","CONFIRMED"),"the refused one left no payment");
  }
  f.balancedLedger();
 }

 @Test void twoRefundsAskedTogetherNeverGiveBackMoreThanWasPaid()throws Exception{
  ready();var f=host.new Fx(false).configured();f.openShift(f.cashierA,0);
  OperationWorkflow.Actor second=f.actor("m19:refund_request","m19:read");
  for(int round=0;round<5;round++){
   UUID payment=f.id(f.pay(f.cashierA,f.issuedInvoice(),"CASH",2200,"refund-"+round,"receivedMinor",2200),"paymentId");
   oneWins(together(()->f.cashier.requestRefund(f.c(f.cashierA),payment,f.m("amountMinor",1500,"reason","synthetic one")),
     ()->f.cashier.requestRefund(f.c(second),payment,f.m("amountMinor",1500,"reason","synthetic two"))),"m19_refund_exceeds_payment");
   assertEquals(1500L*(round+1),sum(f,"m19_refunds","REQUESTED"));
  }
 }

 @Test void twoCashiersPayingOutOneRefundHandOverTheCashOnce()throws Exception{
  ready();var f=host.new Fx(false).configured();
  OperationWorkflow.Actor second=f.actor("m19:cashier","m19:read");
  f.openShift(f.cashierA,0);f.openShift(second,5000);
  UUID bill=f.issuedInvoice();
  UUID payment=f.id(f.pay(f.cashierA,bill,"CASH",2200,"paid-out-once","receivedMinor",2200),"paymentId");
  UUID refund=f.id(f.cashier.requestRefund(f.c(f.cashierA),payment,f.m("amountMinor",700,"reason","synthetic overcharge")),"refundId");
  f.cashier.decideRefund(f.c(f.supervisor),refund,f.m("decision","APPROVE"));
  oneWins(together(()->f.cashier.settleRefund(f.c(f.cashierA),refund,f.m("settlementRef","drawer-a")),
    ()->f.cashier.settleRefund(f.c(second),refund,f.m("settlementRef","drawer-b"))),"invalid_state");
  assertEquals(1500L,paid(f,bill),"the bill fell once");
  assertEquals(700L,sum(f,"m19_refunds","SETTLED"));
  long drawers=f.cashier.shifts(f.cashierA,"OPEN").stream().mapToLong(s->((Number)s.get("expectedCashMinor")).longValue()).sum();
  assertEquals(5000L+2200L-700L,drawers,"the cash left one drawer, once");
  f.balancedLedger();
 }
}
