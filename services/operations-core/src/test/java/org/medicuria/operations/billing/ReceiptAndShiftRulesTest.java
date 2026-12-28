package org.medicuria.operations.billing;

import static org.junit.jupiter.api.Assertions.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;

/** The name of a service in each language, the receipt without accounting lines, and when an open shift is late. Pure, no database. */
final class ReceiptAndShiftRulesTest {
 private static final ZoneId DOUALA=ZoneId.of("Africa/Douala");
 private static boolean late(String opened,String now,long hours){return CashierService.openPastDay(Instant.parse(opened),Instant.parse(now),DOUALA,hours);}

 @Test void aServiceTypedInOneLanguageReadsInTheOther(){
  assertEquals("Antenatal",ServiceNames.en("PRENATALE"));assertEquals("Antenatal consultation",ServiceNames.en("Consultation  pr\u00e9natale"));
  assertEquals("PRENATALE",ServiceNames.fr("PRENATALE",null));assertEquals("Consultation g\u00e9n\u00e9rale",ServiceNames.fr("General consultation"," "));
 }
 @Test void theHospitalsOwnNamesComeFirstAndOtherNamesStay(){
  assertEquals("Visite de la m\u00e8re",ServiceNames.fr("Antenatal","Visite de la m\u00e8re"));
  assertEquals("Echographie prenatale",ServiceNames.en("Echographie prenatale"),"part of a longer name is never translated");
  assertEquals("Full blood count",ServiceNames.fr("Full blood count",null));assertNull(ServiceNames.en(null));assertNull(ServiceNames.fr(null,null));
 }
 @Test void thePatientsReceiptHasNoAccountingLines(){
  Map<String,Object> s=new HashMap<>();s.put("amountMinor",5000L);s.put("ledgerJournalId",UUID.randomUUID().toString());
  s.put("journalLines",List.of(Map.of("account_code","SYN-CASH","name","Cash","debit_minor",5000L,"credit_minor",0L)));
  Map<String,Object> t=new HashMap<>();t.put("template_id",UUID.randomUUID());t.put("issuer_name","Hospital");
  for(String doc:List.of("P11","DOC-M19-10")){
   String h=BillingPrintService.PrintRender.html(doc,"en",t,s,1,0,"XAF");
   assertFalse(h.contains("SYN-CASH")||h.contains("Ledger journal")||h.contains("Debit"),doc);
  }
 }
 @Test void aShiftIsLateOnceTheDayChangedAndTheHoursPassed(){
  assertFalse(late("2026-12-25T07:00:00Z","2026-12-25T22:30:00Z",14),"still its own day in Douala (23:30)");
  assertTrue(late("2026-12-25T07:00:00Z","2026-12-25T23:30:00Z",14),"past midnight in Douala");
  assertFalse(late("2026-12-25T18:00:00Z","2026-12-26T06:30:00Z",14),"a night shift at work");
  assertTrue(late("2026-12-25T18:00:00Z","2026-12-26T08:00:00Z",14));
  assertTrue(late("2026-12-25T22:00:00Z","2026-12-25T23:00:00Z",0),"0 = as soon as the day changes");
 }
}
