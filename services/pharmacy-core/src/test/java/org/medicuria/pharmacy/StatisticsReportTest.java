package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.pharmacy.StatisticsReport.by;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.medicuria.pharmacy.StatisticsReport.Period;
import org.medicuria.pharmacy.StatisticsReport.Refusal;

/** The statistician contract document, period rules and the stock arithmetic, without a database. */
class StatisticsReportTest {
 private static Refusal refused(String from,String to,String zone){return assertThrows(Refusal.class,()->Period.parse(from,to,zone));}
 private static BigDecimal d(String v){return new BigDecimal(v);}
 private static BigDecimal[] days(String...v){BigDecimal[] out=new BigDecimal[v.length];for(int i=0;i<v.length;i++)out[i]=v[i]==null?null:d(v[i]);return out;}

 @Test void aPeriodIsInclusiveLocalDatesAndAHalfOpenInstantRange(){
  Period p=Period.parse("2026-12-01","2026-12-08","Africa/Douala");
  assertEquals(Instant.parse("2026-11-30T23:00:00Z"),p.start());
  assertEquals(Instant.parse("2026-12-08T23:00:00Z"),p.end());
  assertEquals(8,p.days());
  assertEquals(p.end(),p.dayStart(p.days()));
  assertEquals("UTC",Period.parse("2026-12-01","2026-12-01",null).zone().getId(),"a missing zone is UTC");
  assertEquals(1,Period.parse("2026-12-01","2026-12-01",null).days());
  assertEquals(366,Period.parse("2028-01-01","2028-12-31","UTC").days());
 }
 @Test void invalidPeriodsAndZonesAreRefusedWith400(){
  for(String[] bad:new String[][]{{null,"2026-12-01"},{"2026-12-01",null},{"2026-12-02","2026-12-01"},{"01/12/2026","2026-12-02"},{"2026-02-30","2026-03-01"},{"2026-01-01","2027-01-02"},{"","2026-12-01"}}){
   Refusal r=refused(bad[0],bad[1],"UTC");
   assertEquals("invalid_period",r.code(),bad[0]+".."+bad[1]);assertEquals(400,r.status());
  }
  for(String bad:new String[]{"Mars/Olympus","+02:00","UTC+1","Africa/Douala; DROP"}){
   Refusal r=refused("2026-12-01","2026-12-01",bad);
   assertEquals("invalid_zone",r.code(),bad);assertEquals(400,r.status());
  }
 }
 @Test void localDaysFollowTheZoneAcrossAClockChange(){
  Period p=Period.parse("2026-03-28","2026-03-30","Europe/Paris"); // 29 March 2026 has 23 hours in Paris
  assertEquals(Instant.parse("2026-03-28T23:00:00Z"),p.dayStart(1));
  assertEquals(Instant.parse("2026-03-29T22:00:00Z"),p.dayStart(2));
  assertEquals(1,p.dayIndex(Instant.parse("2026-03-29T21:59:59Z")));
  assertEquals(2,p.dayIndex(Instant.parse("2026-03-29T22:00:00Z")));
  assertEquals(-1,p.dayIndex(Instant.parse("2026-03-27T22:59:59Z")));
  assertEquals("{\"2026-03-27T23:00:00Z\",\"2026-03-28T23:00:00Z\",\"2026-03-29T22:00:00Z\"}",p.dayStartsLiteral());
 }
 @Test void onlyDaysThatHaveEndedAtTheCutoffAreCounted(){
  Period p=Period.parse("2026-12-01","2026-12-03","UTC");
  assertEquals(0,p.endedDays(Instant.parse("2026-12-01T23:59:59Z")));
  assertEquals(1,p.endedDays(Instant.parse("2026-12-02T00:00:00Z")));
  assertEquals(3,p.endedDays(Instant.parse("2027-01-01T00:00:00Z")));
  assertEquals(0,p.endedDays(Instant.parse("2026-11-01T00:00:00Z")));
 }

 @SuppressWarnings("unchecked")
 @Test void theDocumentHasTheContractShapeWithDecimalStringsAndUndefinedRates(){
  Period p=Period.parse("2026-12-01","2026-12-08","Africa/Douala");
  Map<String,Object> doc=new StatisticsReport("pharmacy")
   .indicator("pharmacy.quantity_dispensed","Quantity dispensed","Quantité délivrée","QUANTITY","STOCK")
   .indicator("pharmacy.dispensing_events","Dispensing events","Délivrances","COUNT","EVENTS")
   .indicator("pharmacy.rate","Rate","Taux","PERCENT","EVENTS")
   .count("pharmacy.dispensing_events",by(),0)
   .value("pharmacy.quantity_dispensed",by("product","P1","unit","TAB"),d("12.5000"))
   .value("pharmacy.quantity_dispensed",by("unit","TAB"),d("1000000000000"))
   .percent("pharmacy.rate",by(),1,3)
   .percent("pharmacy.rate",by("category","X"),2,0)
   .notCaptured("pharmacy.tracer_medicines","Tracer medicines","Médicaments traceurs","NEEDS_HOSPITAL_DEFINITION")
   .quality("pharmacy.open_dispense_exceptions","Open exceptions","Exceptions ouvertes",3)
   .build(p,Instant.parse("2026-12-08T11:02:00.987Z"));
  assertEquals(List.of("area","from","to","zone","cutoff","indicators","rows","notCaptured","quality"),List.copyOf(doc.keySet()));
  assertEquals("pharmacy",doc.get("area"));assertEquals("2026-12-01",doc.get("from"));assertEquals("2026-12-08",doc.get("to"));
  assertEquals("Africa/Douala",doc.get("zone"));assertEquals("2026-12-08T11:02:00Z",doc.get("cutoff"));
  var indicators=(List<Map<String,Object>>)doc.get("indicators");
  assertEquals(Map.of("key","pharmacy.quantity_dispensed","en","Quantity dispensed","fr","Quantité délivrée","unit","QUANTITY","counts","STOCK"),indicators.get(0));
  var rows=(List<Map<String,Object>>)doc.get("rows");
  assertEquals(List.of("indicator","breakdown","value","numerator","denominator","status"),List.copyOf(rows.get(0).keySet()));
  assertEquals("0",rows.get(0).get("value"));assertEquals(Map.of(),rows.get(0).get("breakdown"));assertEquals("OBSERVED",rows.get(0).get("status"));
  assertNull(rows.get(0).get("numerator"));assertNull(rows.get(0).get("denominator"));
  assertEquals("12.5",rows.get(1).get("value"));assertEquals(Map.of("product","P1","unit","TAB"),rows.get(1).get("breakdown"));
  assertEquals("1000000000000",rows.get(2).get("value"),"never exponent notation");
  assertEquals("33.33",rows.get(3).get("value"));assertEquals("1",rows.get(3).get("numerator"));assertEquals("3",rows.get(3).get("denominator"));
  assertNull(rows.get(4).get("value"));assertEquals("UNDEFINED",rows.get(4).get("status"));
  assertEquals("2",rows.get(4).get("numerator"));assertEquals("0",rows.get(4).get("denominator"));
  for(var row:rows)for(String k:new String[]{"value","numerator","denominator"})assertTrue(row.get(k)==null||row.get(k) instanceof String,"decimal strings, never floats");
  assertEquals(List.of(Map.of("key","pharmacy.tracer_medicines","en","Tracer medicines","fr","Médicaments traceurs","reason","NEEDS_HOSPITAL_DEFINITION")),doc.get("notCaptured"));
  assertEquals(List.of(Map.of("key","pharmacy.open_dispense_exceptions","en","Open exceptions","fr","Exceptions ouvertes","count",3L)),doc.get("quality"));
 }
 @Test void theBuilderRefusesAnythingOutsideTheContractVocabulary(){
  StatisticsReport r=new StatisticsReport("pharmacy").indicator("pharmacy.a","A","A","COUNT","ITEMS");
  assertThrows(IllegalArgumentException.class,()->r.indicator("pharmacy.a","A","A","COUNT","ITEMS"),"declared twice");
  assertThrows(IllegalArgumentException.class,()->r.indicator("inpatient.b","B","B","COUNT","ITEMS"),"another area");
  assertThrows(IllegalArgumentException.class,()->r.indicator("pharmacy.B","B","B","COUNT","ITEMS"),"not snake case");
  assertThrows(IllegalArgumentException.class,()->r.indicator("pharmacy.b","B","B","LITRES","ITEMS"));
  assertThrows(IllegalArgumentException.class,()->r.indicator("pharmacy.b","B","B","COUNT","PATIENTS"));
  assertThrows(IllegalArgumentException.class,()->r.indicator("pharmacy.b","B","","COUNT","ITEMS"),"a French label is required");
  assertThrows(IllegalArgumentException.class,()->r.count("pharmacy.undeclared",by(),1));
  assertThrows(IllegalArgumentException.class,()->r.count("pharmacy.a",by("patient","x"),1),"only the contract breakdown keys");
  assertThrows(IllegalArgumentException.class,()->r.count("pharmacy.a",by("prescriber","x"),1));
  r.count("pharmacy.a",by("product","P","unit","U"),1);
  assertThrows(IllegalArgumentException.class,()->r.count("pharmacy.a",by("unit","U","product","P"),2),"one row per indicator and breakdown");
  assertThrows(IllegalArgumentException.class,()->r.notCaptured("pharmacy.x","X","X","UNKNOWN_REASON"));
 }

 @Test void closingStockIsOpeningPlusEveryMovementOfThePeriod(){
  Instant t=Instant.parse("2026-11-01T00:00:00Z");
  var s=new StatisticsService.Stock(3);
  s.add(0,"RECEIPT",null,d("100.0000"),t);
  s.add(0,"DISPENSE",null,d("-40.0000"),t.plusSeconds(60));
  s.add(1,"RECEIPT",null,d("20.5000"),t.plusSeconds(120));
  s.add(1,"DISPENSE",null,d("-10.0000"),t.plusSeconds(180));
  s.add(2,"ADJUST_OUT","EXPIRED",d("-5.0000"),t.plusSeconds(240));
  s.add(2,"ADJUST_OUT","BROKEN",d("-1.5000"),t.plusSeconds(300));
  s.add(3,"RETURN",null,d("2.0000"),t.plusSeconds(360));
  s.add(3,"ADJUST_IN",null,d("1.0000"),t.plusSeconds(420));
  assertEquals(0,d("60").compareTo(s.opening));
  BigDecimal rebuilt=s.opening.add(s.moved("RECEIPT")).add(s.moved("RETURN")).add(s.moved("ADJUST_IN")).add(s.moved("ADJUST_OUT")).add(s.moved("DISPENSE"));
  assertEquals(0,d("67").compareTo(s.closing()));
  assertEquals(0,rebuilt.compareTo(s.closing()),"closing = opening + receipts + returns + adjustments in - adjustments out - consumption");
  assertEquals(0,d("5").compareTo(s.adjustedOutByReason.get("EXPIRED")));assertEquals(0,d("1.5").compareTo(s.adjustedOutByReason.get("BROKEN")));
  assertEquals(t,s.first);
  assertEquals(0,d("10.5").compareTo(s.daily[0]));assertEquals(0,d("-6.5").compareTo(s.daily[1]));assertEquals(0,d("3").compareTo(s.daily[2]));
  assertEquals("67",StatisticsReport.decimal(s.closing()));
 }
 @Test void daysOutOfStockCountsEndOfDayBalancesOfZeroOrLess(){
  // opening 5; day0 -5 (ends at 0: out); day1 nothing (still 0: out); day2 +10 (in stock); day3 -10 (out); day4 +1 -1 within the day nets to nothing (out)
  BigDecimal[] daily=days("-5",null,"10","-10","0");
  assertEquals(4,StatisticsService.daysOutOfStock(d("5"),daily,0,5));
  assertEquals(2,StatisticsService.daysOutOfStock(d("5"),daily,0,2),"days that had not ended at the cutoff are not counted");
  assertEquals(0,StatisticsService.daysOutOfStock(d("5"),daily,0,0));
  assertEquals(0,StatisticsService.daysOutOfStock(d("5"),days(null,null,null),0,3),"stock on hand throughout");
  assertEquals(3,StatisticsService.daysOutOfStock(d("0"),days(null,null,null),0,3),"no stock throughout");
  // first stock entry on day 2: the two days before it are not out-of-stock days of a product the facility did not hold yet
  assertEquals(1,StatisticsService.daysOutOfStock(d("0"),days(null,null,"4","-4"),2,4));
  assertEquals(0,StatisticsService.daysOutOfStock(d("0"),days(null,null,"4",null),2,4));
 }
 @Test void aTracerMedicineIsInStockOnADayWhenAnyOfItsUnitsEndsTheDayAboveZero(){
  // tablets: opening 2, out on day 1, back on day 3; bottles: none until day 2, gone on day 3
  List<BigDecimal> opening=List.of(d("2"),d("0"));
  List<BigDecimal[]> daily=List.of(days(null,"-2",null,"5"),days(null,null,"1","-1"));
  assertEquals(3,StatisticsService.daysInStock(opening,daily,4),"day 0 tablets, day 2 bottles, day 3 tablets; day 1 nothing");
  assertEquals(1,StatisticsService.daysInStock(opening,daily,2),"only the days that had ended are counted");
  assertEquals(0,StatisticsService.daysInStock(opening,daily,0));
  assertEquals(0,StatisticsService.daysInStock(List.of(),List.of(),5),"a listed medicine with no stock line was never in stock");
  assertEquals(0,StatisticsService.daysInStock(List.of(d("-1")),List.<BigDecimal[]>of(days(null,null)),2),"a negative balance is not stock");
 }
}
