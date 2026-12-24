package org.medicuria.operations.statistics;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import org.medicuria.operations.statistics.StatResult.Counts;
import org.medicuria.operations.statistics.StatResult.Reason;
import org.medicuria.operations.statistics.StatResult.Unit;
import static org.junit.jupiter.api.Assertions.*;

/**
 * The shape of a statistics answer: money names its currency, a rate without a denominator is undefined, and an
 * unavailable figure is not shown as zero. Needs no database.
 */
final class StatResultTest {
 private static StatResult result(String area){
  return new StatResult(area,StatPeriod.parse("2026-12-01","2026-12-08","Africa/Douala"),Instant.parse("2026-12-08T11:02:00Z"));
 }
 @SuppressWarnings("unchecked") private static List<Map<String,Object>> list(Map<String,Object> m,String key){return (List<Map<String,Object>>)m.get(key);}

 @Test void theAnswerHasTheContractShape(){
  Map<String,Object> m=result("blood")
   .indicator("blood.units_received","Units received","Poches reçues",Unit.COUNT,Counts.STOCK)
   .count("blood.units_received",Map.of(),12).count("blood.units_received",Map.of("product","RBC"),12)
   .notCaptured("blood.requests","Requests","Demandes",Reason.NO_SOURCE_FIELD)
   .quality("blood.available_past_expiry","Expired","Périmées",3).toMap();
  assertEquals(List.of("area","from","to","zone","cutoff","indicators","rows","notCaptured","quality"),List.copyOf(m.keySet()));
  assertEquals("blood",m.get("area"));assertEquals("2026-12-01",m.get("from"));assertEquals("2026-12-08",m.get("to"));
  assertEquals("Africa/Douala",m.get("zone"));assertEquals("2026-12-08T11:02:00Z",m.get("cutoff"));
  assertEquals(Map.of("key","blood.units_received","en","Units received","fr","Poches reçues","unit","COUNT","counts","STOCK"),list(m,"indicators").getFirst());
  Map<String,Object> total=list(m,"rows").getFirst();
  assertEquals(List.of("indicator","breakdown","value","numerator","denominator","status"),List.copyOf(total.keySet()));
  assertEquals(Map.of(),total.get("breakdown"));assertEquals("12",total.get("value"));
  assertNull(total.get("numerator"));assertNull(total.get("denominator"));assertEquals("OBSERVED",total.get("status"));
  assertEquals(Map.of("product","RBC"),list(m,"rows").get(1).get("breakdown"));
  assertEquals(Map.of("key","blood.requests","en","Requests","fr","Demandes","reason","NO_SOURCE_FIELD"),list(m,"notCaptured").getFirst());
  assertEquals(3L,list(m,"quality").getFirst().get("count"));
 }

 @Test void valuesAreWrittenAsJsonStringsAndAbsentPartsAsNull(){
  Map<String,Object> m=result("finance")
   .indicator("finance.collected_amount","Collected","Encaissé",Unit.AMOUNT,Counts.MONEY)
   .amount("finance.collected_amount",Map.of("currency","XAF"),2200,0).toMap();
  JsonNode row=JsonMapper.builder().build().readTree(JsonMapper.builder().build().writeValueAsString(m)).get("rows").get(0);
  assertTrue(row.get("value").isString());assertEquals("2200",row.get("value").asString());
  assertTrue(row.has("numerator")&&row.get("numerator").isNull());assertTrue(row.has("denominator")&&row.get("denominator").isNull());
  assertEquals("XAF",row.get("breakdown").get("currency").asString());
 }

 @Test void minorUnitsUseTheDigitsOfTheCurrency(){
  assertEquals("2200",StatResult.decimal(2200,0));
  assertEquals("22.00",StatResult.decimal(2200,2));
  assertEquals("0.05",StatResult.decimal(5,2));
  assertEquals("0.000",StatResult.decimal(0,3));
  assertEquals("-1.50",StatResult.decimal(-150,2));
  assertThrows(IllegalArgumentException.class,()->StatResult.decimal(1,5));
 }

 @Test void anAmountMustNameItsCurrency(){
  StatResult r=result("finance").indicator("finance.collected_amount","Collected","Encaissé",Unit.AMOUNT,Counts.MONEY);
  assertThrows(IllegalArgumentException.class,()->r.amount("finance.collected_amount",Map.of(),100,2));
  assertThrows(IllegalArgumentException.class,()->r.amount("finance.collected_amount",Map.of("category","CASH"),100,2));
 }

 @Test void aRateCarriesItsPartsAndIsUndefinedOnAZeroDenominator(){
  Map<String,Object> m=result("surgery")
   .indicator("surgery.emergency_share","Emergency share","Part des urgences",Unit.PERCENT,Counts.EVENTS)
   .indicator("surgery.elective_share","Elective share","Part des électives",Unit.PERCENT,Counts.EVENTS)
   .percent("surgery.emergency_share",Map.of(),1,3).percent("surgery.elective_share",Map.of(),0,0).toMap();
  Map<String,Object> third=list(m,"rows").get(0),none=list(m,"rows").get(1);
  assertEquals("33.3",third.get("value"));assertEquals("1",third.get("numerator"));assertEquals("3",third.get("denominator"));assertEquals("OBSERVED",third.get("status"));
  assertNull(none.get("value"));assertEquals("0",none.get("numerator"));assertEquals("0",none.get("denominator"));assertEquals("UNDEFINED",none.get("status"));
 }

 @Test void aRealZeroIsObserved(){
  Map<String,Object> m=result("blood").indicator("blood.units_issued","Issued","Délivrées",Unit.COUNT,Counts.STOCK).count("blood.units_issued",Map.of(),0).toMap();
  assertEquals("0",list(m,"rows").getFirst().get("value"));assertEquals("OBSERVED",list(m,"rows").getFirst().get("status"));
 }

 @Test void aDisabledModuleGivesNoFigure(){
  Map<String,Object> m=result("blood").indicator("blood.units_issued","Issued","Délivrées",Unit.COUNT,Counts.STOCK).moduleDisabled().toMap();
  Map<String,Object> row=list(m,"rows").getFirst();
  assertNull(row.get("value"));assertEquals("NOT_APPLICABLE",row.get("status"));assertEquals(Map.of(),row.get("breakdown"));
  assertEquals("MODULE_DISABLED",list(m,"notCaptured").getFirst().get("reason"));
  assertEquals(1,list(m,"indicators").size());
 }

 @Test void onlyContractKeysAndDeclaredIndicatorsAreAccepted(){
  StatResult r=result("blood").indicator("blood.units_issued","Issued","Délivrées",Unit.COUNT,Counts.STOCK);
  assertThrows(IllegalArgumentException.class,()->r.count("blood.units_issued",Map.of("patient","x"),1),"breakdown key outside the contract");
  assertThrows(IllegalArgumentException.class,()->r.count("blood.unknown",Map.of(),1),"indicator not declared");
  assertThrows(IllegalArgumentException.class,()->r.indicator("finance.x","X","X",Unit.COUNT,Counts.ITEMS),"key of another area");
  assertThrows(IllegalArgumentException.class,()->r.indicator("blood.Units Issued","X","X",Unit.COUNT,Counts.ITEMS),"key not snake_case");
  assertThrows(IllegalArgumentException.class,()->r.indicator("blood.units_issued","Issued","Délivrées",Unit.COUNT,Counts.STOCK),"declared twice");
  r.count("blood.units_issued",Map.of("product","RBC"),1);
  assertTrue(r.has("blood.units_issued",Map.of("product","RBC")));assertFalse(r.has("blood.units_issued",Map.of()));
  assertThrows(IllegalArgumentException.class,()->r.count("blood.units_issued",Map.of("product","RBC"),2),"same row twice");
  assertThrows(IllegalArgumentException.class,()->r.count("blood.units_issued",Map.of(),-1));
 }
}
