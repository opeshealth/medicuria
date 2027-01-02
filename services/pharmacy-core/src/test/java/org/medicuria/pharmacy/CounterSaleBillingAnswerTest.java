package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;

import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.medicuria.pharmacy.Domain.Violation;
import tools.jackson.databind.json.JsonMapper;

/** The answer of billing for a counter sale, as M19 writes it: the number of the bill is a JSON number. No network, SYNTHETIC data. */
class CounterSaleBillingAnswerTest {
 private static final JsonMapper JSON=JsonMapper.builder().build();
 private static final UUID SALE=UUID.randomUUID();
 private static CounterSaleBilling.Bill read(String state,String number){
  return HttpCounterSaleBilling.bill(SALE,JSON.readTree("{\"saleId\":\""+SALE+"\",\"state\":\""+state+"\",\"invoiceId\":\"inv-1\",\"invoiceNumber\":"+number+",\"currency\":\"XAF\",\"totalMinor\":1500,"
   +"\"lines\":[{\"lineNo\":1,\"unitPriceMinor\":500,\"totalMinor\":1500}]}"));
 }
 @Test void theNumberOfTheBillIsReadAsANumberOrAText(){
  var bill=read("NOT_PAID","1042");
  assertEquals("1042",bill.invoiceNumber());assertEquals("inv-1",bill.invoiceId());assertEquals("XAF",bill.currency());assertEquals(1500L,bill.totalMinor());
  assertEquals(500L,bill.lines().getFirst().unitPriceMinor());
  assertEquals("F-7",read("PAID","\"F-7\"").invoiceNumber());
  assertNull(read("NOT_PAID","null").invoiceNumber());
 }
 @Test void oneAnswerHoldsManyBills(){
  UUID other=UUID.randomUUID(),odd=UUID.randomUUID(),stranger=UUID.randomUUID();
  var bills=HttpCounterSaleBilling.bills(List.of(SALE,other,odd),JSON.readTree("{\"items\":[{\"saleId\":\""+SALE+"\",\"state\":\"PAID\",\"invoiceNumber\":7},{\"saleId\":\""+other+"\",\"state\":\"NOT_PAID\",\"cancellationAsked\":true},"
   +"{\"saleId\":\""+odd+"\",\"state\":\"SOMETHING\"},{\"saleId\":\""+stranger+"\",\"state\":\"PAID\"}]}"));
  assertEquals(java.util.Set.of(SALE,other),bills.keySet(),"one that is not understood, or was not asked for, is left out");
  assertEquals("7",bills.get(SALE).invoiceNumber());assertFalse(bills.get(SALE).cancellationAsked());assertTrue(bills.get(other).cancellationAsked());
  assertEquals(CounterSaleBilling.UNAVAILABLE,assertThrows(Violation.class,()->HttpCounterSaleBilling.bills(List.of(SALE),JSON.readTree("{}"))).code());
 }
 @Test void anUnknownStateIsNoAnswer(){
  assertEquals(CounterSaleBilling.UNAVAILABLE,assertThrows(Violation.class,()->read("SOMETHING","1")).code());
 }
}
