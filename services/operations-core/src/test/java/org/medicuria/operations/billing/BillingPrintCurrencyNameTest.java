package org.medicuria.operations.billing;

import static org.junit.jupiter.api.Assertions.*;
import java.util.*;
import org.junit.jupiter.api.Test;

/** Printouts show the hospital's own currency name (M19 currency_display_names) in the print's language, and the ISO code when none is set. Pure, no database. */
final class BillingPrintCurrencyNameTest {
 private static final List<Map<String,String>> STORED=List.of(Map.of("code","XAF","en","CFA francs","fr","francs CFA"));
 private static Map<String,Object> receipt(){Map<String,Object> s=new HashMap<>();s.put("amountMinor",150000L);s.put("tenderCode","CASH");return s;}
 private static Map<String,Object> template(){Map<String,Object> t=new HashMap<>();t.put("template_id",UUID.randomUUID());t.put("issuer_name","Hospital");return t;}

 @Test void namesFollowThePrintLanguage(){
  assertEquals(Map.of("XAF","CFA francs"),BillingPrintService.PrintRender.currencyNames(STORED,"en"));
  assertEquals(Map.of("XAF","francs CFA"),BillingPrintService.PrintRender.currencyNames(STORED,"fr"));
 }
 @Test void nothingSetMeansNoNames(){
  assertTrue(BillingPrintService.PrintRender.currencyNames(null,"en").isEmpty());
  assertTrue(BillingPrintService.PrintRender.currencyNames("junk","fr").isEmpty());
 }
 @Test void receiptShowsTheNameInItsLanguage(){
  String fr=BillingPrintService.PrintRender.html("P11","fr",template(),receipt(),1,0,"XAF",BillingPrintService.PrintRender.currencyNames(STORED,"fr"));
  assertTrue(fr.contains("150\u202f000 francs CFA"),fr);
  assertFalse(fr.contains("150\u202f000 XAF"));
  String en=BillingPrintService.PrintRender.html("P11","en",template(),receipt(),1,0,"XAF",BillingPrintService.PrintRender.currencyNames(STORED,"en"));
  assertTrue(en.contains("150\u202f000 CFA francs"),en);
 }
 @Test void fallsBackToTheIsoCode(){
  String h=BillingPrintService.PrintRender.html("P11","en",template(),receipt(),1,0,"XAF",Map.of());
  assertTrue(h.contains("150\u202f000 XAF"),h);
  assertTrue(BillingPrintService.PrintRender.html("P11","en",template(),receipt(),1,0,"XAF").contains("150\u202f000 XAF"));
 }
 @Test void dailyReportRowsUseTheNameToo(){
  Map<String,Object> s=new HashMap<>();
  Map<String,Object> row=new HashMap<>();row.put("currency","XAF");row.put("minorDigits",0);row.put("paidMinor",500L);row.put("refundedMinor",0L);row.put("netMinor",500L);
  s.put("netByCurrency",List.of(row));
  String h=BillingPrintService.PrintRender.html("DOC-M19-09","fr",template(),s,1,2,"",BillingPrintService.PrintRender.currencyNames(STORED,"fr"));
  assertTrue(h.contains("500 francs CFA"),h);
  assertFalse(h.contains(">XAF<"),h);
 }
}
