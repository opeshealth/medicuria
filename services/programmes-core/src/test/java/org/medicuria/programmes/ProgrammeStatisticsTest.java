package org.medicuria.programmes;

import static org.junit.jupiter.api.Assertions.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.programmes.Domain.*;

/** Hospital statistician contract v1 for the programmes area: period parsing, the rendered shape and the checks made before any database access. Pure. */
class ProgrammeStatisticsTest {
 static StatisticsReport report(){return new StatisticsReport("programmes",StatisticsReport.period("2026-11-01","2026-11-30","Africa/Douala"),Instant.parse("2026-11-30T10:00:00Z"));}
 static String refused(Runnable r){var e=assertThrows(StatisticsReport.Refused.class,r::run);return e.status+" "+e.code;}
 static String code(Runnable r){try{r.run();return "NO_ERROR";}catch(Violation v){return v.code();}}
 @SuppressWarnings("unchecked") static List<Map<String,Object>> list(Map<String,Object> body,String key){return (List<Map<String,Object>>)body.get(key);}

 @Test void aPeriodIsWholeLocalDaysAndBadInputIsRefused(){
  var p=StatisticsReport.period("2026-11-01","2026-11-30","Africa/Douala");
  assertEquals(Instant.parse("2026-10-31T23:00:00Z"),p.start());assertEquals(Instant.parse("2026-11-30T23:00:00Z"),p.end());
  assertEquals("UTC",StatisticsReport.period("2026-11-01","2026-11-01",null).zone());
  assertEquals("400 invalid_period",refused(()->StatisticsReport.period(null,"2026-11-30",null)));
  assertEquals("400 invalid_period",refused(()->StatisticsReport.period("2026-11-30","2026-11-01",null)));
  assertEquals("400 invalid_period",refused(()->StatisticsReport.period("2026-01-01","2027-01-02",null)));
  assertEquals("400 invalid_period",refused(()->StatisticsReport.period("30/11/2026","2026-11-30",null)));
  assertEquals("400 invalid_zone",refused(()->StatisticsReport.period("2026-11-01","2026-11-30","Nowhere/Land")));
 }
 @Test void countsAreDecimalStringsAndARateWithNoDenominatorIsUndefined(){
  var body=report().indicator("programmes.reports_expected","Due","Attendus","COUNT","ITEMS").indicator("programmes.reports_submitted_rate","Rate","Taux","PERCENT","ITEMS")
   .indicator("programmes.reports_on_time_rate","On time","Dans les délais","PERCENT","ITEMS")
   .spread("programmes.reports_expected",List.of(Map.of("code","SYN-WEEKLY","n",3L)),"n","code")
   .ratio("programmes.reports_submitted_rate",Map.of(),BigDecimal.valueOf(2),BigDecimal.valueOf(3),1)
   .ratio("programmes.reports_on_time_rate",Map.of(),BigDecimal.ZERO,BigDecimal.ZERO,1).build();
  var rows=list(body,"rows");
  assertEquals("3",rows.get(0).get("value"));assertEquals(Map.of(),rows.get(0).get("breakdown"));
  assertEquals(Map.of("code","SYN-WEEKLY"),rows.get(1).get("breakdown"));
  assertEquals("66.7",rows.get(2).get("value"));assertEquals("2",rows.get(2).get("numerator"));assertEquals("3",rows.get(2).get("denominator"));assertEquals("OBSERVED",rows.get(2).get("status"));
  assertEquals("UNDEFINED",rows.get(3).get("status"));assertNull(rows.get(3).get("value"));assertEquals("0",rows.get(3).get("denominator"));
  assertEquals("programmes",body.get("area"));assertEquals("Africa/Douala",body.get("zone"));assertEquals("2026-11-30T10:00:00Z",body.get("cutoff"));
 }
 @Test void theBuilderRefusesKeysOutsideTheContract(){
  var r=report().indicator("programmes.cases_observed","Cases","Cas","COUNT","EVENTS");
  assertThrows(IllegalArgumentException.class,()->r.indicator("referrals.sent","A","A","COUNT","EVENTS"));
  assertThrows(IllegalArgumentException.class,()->r.count("programmes.cases_observed",Map.of("caseId","x"),1));
  assertThrows(IllegalArgumentException.class,()->r.notCaptured("programmes.x","A","A","LATER"));
  assertThrows(IllegalStateException.class,r::build,"an indicator without its facility total");
 }
 @Test void theAreaDeclaresItsIndicatorsAndWhatTheServiceCannotProduce(){
  var r=ProgrammeStatistics.declare(report());
  List<String> keys=List.of("programmes.cases_observed","programmes.cases_notified","programmes.notification_overdue","programmes.reports_expected","programmes.reports_submitted",
   "programmes.reports_submitted_on_time","programmes.reports_zero_attested","programmes.reports_submitted_rate","programmes.reports_on_time_rate","programmes.programme_cases",
   "programmes.cases_with_linked_lab_result","programmes.cases_with_linked_treatment","programmes.cases_with_linked_admission","programmes.outcomes_died",
   "programmes.interventions_delivered","programmes.interventions_not_delivered","programmes.cases_notified_acknowledged","programmes.programme_cases_confirmed",
   "programmes.programme_cases_by_classification","programmes.outcomes_reviewed","programmes.programme_outcomes_reviewed");
  for(String k:keys)r.count(k,Map.of(),0);
  var body=r.build();
  assertEquals(keys,list(body,"indicators").stream().map(x->x.get("key")).toList());
  assertEquals(List.of("programmes.tuberculosis","programmes.hiv","programmes.pmtct","programmes.vaccination_by_antigen_dose_age","programmes.vaccine_stock_wastage","programmes.nutrition"),
   list(body,"notCaptured").stream().map(x->x.get("key")).toList(),"what no table of this service holds; the figures that wait for an approved list are added when the area is read");
  for(var x:list(body,"notCaptured"))assertEquals("NO_SOURCE_FIELD",x.get("reason"));
  for(var i:list(body,"indicators"))assertFalse(((String)i.get("fr")).isBlank());
 }
 @Test void theCodeListRouteAcceptsTheListOfPositiveMalariaResults(){
  assertTrue(Care.PURPOSES.get("MAL").contains("POSITIVE_RESULT"),"the hospital approves its positive result codes through the ordinary code-list route");
  assertFalse(Care.TUPLES.containsKey("POSITIVE_RESULT"),"each entry is one interpretation code, not a tuple");
  assertFalse(Care.PURPOSES.get("UHC").contains("POSITIVE_RESULT"));assertFalse(Care.PURPOSES.get("FIN").contains("POSITIVE_RESULT"));
 }
 @Test void permissionAreaAndPeriodAreCheckedBeforeAnyDatabaseAccess(){
  assertTrue(Perm.ALL.contains(Perm.STATISTICS_READ));assertEquals("programmes:statistics:read",Perm.STATISTICS_READ);
  var statistics=new ProgrammeStatistics(null);
  var reader=new Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of(Perm.SURVEILLANCE_READ));
  var allowed=new Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of(Perm.STATISTICS_READ));
  assertEquals("permission_denied",code(()->statistics.area(reader,"programmes","2026-11-01","2026-11-30","UTC")));
  assertEquals("permission_denied",code(()->statistics.areas(reader)));
  assertEquals(Map.of("areas",List.of("programmes")),statistics.areas(allowed));
  assertEquals("404 unknown_area",refused(()->statistics.area(allowed,"maternity","2026-11-01","2026-11-30","UTC")));
  assertEquals("400 invalid_period",refused(()->statistics.area(allowed,"programmes","2026-11-01",null,"UTC")));
  assertEquals("400 invalid_zone",refused(()->statistics.area(allowed,"programmes","2026-11-01","2026-11-30","+01:00")));
 }
}
