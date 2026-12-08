package org.medicuria.specialty;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.specialty.SpecialtyApplication.*;

/** Hospital statistician contract v1 for the specialty area: period parsing, the rendered shape and the checks made before any database access. Pure. */
class SpecialtyStatisticsTest{
 static StatisticsReport report(){return new StatisticsReport("specialty",StatisticsReport.period("2026-12-01","2026-12-08","Africa/Douala"),Instant.parse("2026-12-08T11:02:00Z"));}
 static String refused(Runnable r){var e=assertThrows(StatisticsReport.Refused.class,r::run);return e.status+" "+e.code;}
 @SuppressWarnings("unchecked") static List<Map<String,Object>> list(Map<String,Object> body,String key){return (List<Map<String,Object>>)body.get(key);}

 @Test void aPeriodIsWholeLocalDaysAndBadInputIsRefused(){
  var p=StatisticsReport.period("2026-12-01","2026-12-08","Africa/Douala");
  assertEquals(Instant.parse("2026-11-30T23:00:00Z"),p.start());assertEquals(Instant.parse("2026-12-08T23:00:00Z"),p.end());
  assertEquals("UTC",StatisticsReport.period("2026-12-01","2026-12-01",null).zone());
  assertEquals("400 invalid_period",refused(()->StatisticsReport.period("2026-12-01",null,null)));
  assertEquals("400 invalid_period",refused(()->StatisticsReport.period("2026-12-08","2026-12-01",null)));
  assertEquals("400 invalid_period",refused(()->StatisticsReport.period("2026-01-01","2027-01-02",null)));
  assertEquals("400 invalid_zone",refused(()->StatisticsReport.period("2026-12-01","2026-12-08","Nowhere/Land")));
 }
 @Test void countsAreSpreadOverServiceAndStatusWithTheFacilityTotalFirst(){
  List<Map<String,Object>> cells=List.of(Map.of("service","OBGYN","status","REGISTERED","n",2L),Map.of("service","OBGYN","status","CLOSED","n",1L),
   Map.of("service","PEDIATRICS_NEONATOLOGY","status","REGISTERED","n",4L));
  var body=report().indicator("specialty.episodes_started","Started","Commencés","COUNT","EVENTS").indicator("specialty.share","Share","Part","PERCENT","EVENTS")
   .spread("specialty.episodes_started",cells,"n","service","status")
   .ratio("specialty.share",Map.of(),BigDecimal.ZERO,BigDecimal.ZERO,1).build();
  var rows=list(body,"rows");
  assertEquals(Map.of(),rows.get(0).get("breakdown"));assertEquals("7",rows.get(0).get("value"));
  assertEquals(Map.of("service","OBGYN"),rows.get(1).get("breakdown"));assertEquals("3",rows.get(1).get("value"));
  assertEquals(Map.of("service","PEDIATRICS_NEONATOLOGY"),rows.get(2).get("breakdown"));assertEquals("4",rows.get(2).get("value"));
  assertEquals(Map.of("status","CLOSED"),rows.get(3).get("breakdown"));assertEquals("1",rows.get(3).get("value"));
  assertEquals(Map.of("status","REGISTERED"),rows.get(4).get("breakdown"));assertEquals("6",rows.get(4).get("value"));
  assertEquals("UNDEFINED",rows.get(5).get("status"));assertNull(rows.get(5).get("value"));assertEquals("0",rows.get(5).get("denominator"));
  for(var row:rows)assertTrue(row.get("value")==null||row.get("value") instanceof String,"decimal strings, never numbers");
  assertEquals(List.of("area","from","to","zone","cutoff","indicators","rows","notCaptured","quality"),List.copyOf(body.keySet()));
 }
 @Test void theBuilderRefusesKeysOutsideTheContract(){
  var r=report().indicator("specialty.episodes_started","Started","Commencés","COUNT","EVENTS");
  assertThrows(IllegalArgumentException.class,()->r.indicator("maternity.deliveries","A","A","COUNT","EVENTS"));
  assertThrows(IllegalArgumentException.class,()->r.count("specialty.episodes_started",Map.of("episode","x"),1));
  assertThrows(IllegalStateException.class,r::build,"an indicator without its facility total");
 }
 @Test void theAreaDeclaresItsIndicatorsAndTheObstetricFiguresItCannotProduce(){
  var r=SpecialtyStatistics.declare(report());
  List<String> keys=List.of("specialty.episodes_started","specialty.episodes_closed","specialty.episodes_cancelled","specialty.episodes_open",
   "specialty.followups_scheduled","specialty.followups_completed","specialty.followups_missed","specialty.people_enrolled","specialty.episodes_assessed",
   "specialty.treatment_started","specialty.assessments_recorded","specialty.episodes_closed_with_transfer","specialty.followup_attendance_rate",
   "specialty.followups_completed_by_rank");
  for(String k:keys)r.count(k,Map.of(),0);
  r.count("specialty.followups_completed_by_rank",Map.of("code","SYNTH_CONTACT","rank","2"),0);
  var body=r.build();
  assertEquals(keys,list(body,"indicators").stream().map(x->x.get("key")).toList());
  assertEquals(List.of("specialty.delivery_mode","specialty.birth_outcomes","specialty.antenatal_contact_number"),list(body,"notCaptured").stream().map(x->x.get("key")).toList());
  assertEquals(List.of("NO_SOURCE_FIELD","NO_SOURCE_FIELD","NEEDS_HOSPITAL_DEFINITION"),list(body,"notCaptured").stream().map(x->x.get("reason")).toList());
 }
 @Test void permissionAreaAndPeriodAreCheckedBeforeAnyDatabaseAccess(){
  assertTrue(PERMISSIONS.contains(SpecialtyStatistics.PERMISSION));assertEquals("m17:statistics_read",SpecialtyStatistics.PERMISSION);
  var statistics=new SpecialtyStatistics(null,null,Clock.systemUTC());
  var reader=new Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of("m17:read"));
  var allowed=new Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of(SpecialtyStatistics.PERMISSION));
  assertEquals("permission_denied",assertThrows(Problem.class,()->statistics.area(reader,"specialty","2026-12-01","2026-12-08","UTC")).code);
  assertEquals("permission_denied",assertThrows(Problem.class,()->statistics.areas(reader)).code);
  assertEquals(Map.of("areas",List.of("specialty")),statistics.areas(allowed));
  assertEquals("404 unknown_area",refused(()->statistics.area(allowed,"maternity","2026-12-01","2026-12-08","UTC")));
  assertEquals("400 invalid_period",refused(()->statistics.area(allowed,"specialty",null,"2026-12-08","UTC")));
  assertEquals("400 invalid_zone",refused(()->statistics.area(allowed,"specialty","2026-12-01","2026-12-08","+01:00")));
 }
 @Test void theStatisticsRoutesSitBehindTheSameModuleGateAsEveryOtherRoute(){
  assertEquals("M17",Issue71ModuleGateFilter.moduleFor("/api/v1/specialty/statistics"));
  assertEquals("M17",Issue71ModuleGateFilter.moduleFor("/api/v1/specialty/statistics/specialty"));
 }
}
