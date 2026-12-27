package org.medicuria.statistics;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** The hospital's counting rules read from named values: defaults when absent, refusal (never the default) when present but invalid. */
final class StatisticsAreasSettingsTest {
 private static StatisticsAreas.Settings read(String... kv){
  Map<String,String> m=new HashMap<>();for(int i=0;i<kv.length;i+=2)m.put(kv[i],kv[i+1]);
  return StatisticsAreas.Settings.fromParameters(m);
 }

 @Test void absentNullOrBlankValuesTakeTheDefaults(){
  assertEquals(StatisticsAreas.DEFAULTS,StatisticsAreas.Settings.fromParameters(null));
  assertEquals(StatisticsAreas.DEFAULTS,StatisticsAreas.Settings.fromParameters(Map.of()));
  assertEquals(StatisticsAreas.DEFAULTS,read("newVisitRule","  ","leftBeforeSeenHours",""));
  Map<String,String> nulls=new HashMap<>();nulls.put("earlyDeathHours",null);
  assertEquals(StatisticsAreas.DEFAULTS,StatisticsAreas.Settings.fromParameters(nulls));
 }

 @Test void theDefaultsAreTheUsualHealthInformationRules(){
  var d=StatisticsAreas.DEFAULTS;
  assertEquals("CALENDAR_YEAR",d.newVisitRule());assertEquals(24,d.leftBeforeSeenHours());
  assertEquals(24,d.earlyDeathHours());assertEquals(48,d.lateDeathHours());assertEquals("ICD-10",d.diagnosisCodeSystem());
  assertEquals(List.of("O80","O81","O82","O83","O84"),d.deliveryCodePrefixes());assertEquals(List.of("O","A34"),d.obstetricCodePrefixes());
  assertEquals("EXACT_TIME",d.censusMethod());
 }

 @Test void everyRuleCanBeSetAndTheOthersKeepTheirDefault(){
  var s=read("newVisitRule","EVER","leftBeforeSeenHours"," 12 ","earlyDeathHours","6","lateDeathHours","72","diagnosisCodeSystem","ICD-11",
   "deliveryCodePrefixes","JB20, JB21","obstetricCodePrefixes","-");
  assertEquals("EVER",s.newVisitRule());assertEquals(12,s.leftBeforeSeenHours());assertEquals(6,s.earlyDeathHours());assertEquals(72,s.lateDeathHours());
  assertEquals("ICD-11",s.diagnosisCodeSystem());assertEquals(List.of("JB20","JB21"),s.deliveryCodePrefixes());assertEquals(List.of(),s.obstetricCodePrefixes(),"\"-\" is an empty list");
  assertEquals("MIDNIGHT",read("censusMethod","MIDNIGHT").censusMethod());
  var one=read("leftBeforeSeenHours","4");
  assertEquals(4,one.leftBeforeSeenHours());assertEquals(StatisticsAreas.DEFAULTS.newVisitRule(),one.newVisitRule());assertEquals(StatisticsAreas.DEFAULTS.deliveryCodePrefixes(),one.deliveryCodePrefixes());
 }

 @Test void toParametersReadsBackToTheSameRules(){
  for(var s:List.of(StatisticsAreas.DEFAULTS,read("newVisitRule","ROLLING_12_MONTHS","deliveryCodePrefixes","-","obstetricCodePrefixes","O0,O9"))){
   assertEquals(s,StatisticsAreas.Settings.fromParameters(s.toParameters()));
   assertEquals(StatisticsAreas.Settings.PARAMETERS,List.copyOf(s.toParameters().keySet()));
  }
 }

 @Test void aPresentButInvalidValueIsRefusedAndNamed(){
  String[][] bad={{"newVisitRule","FIRST_EVER"},{"newVisitRule","calendar_year"},{"leftBeforeSeenHours","0"},{"leftBeforeSeenHours","169"},{"leftBeforeSeenHours","1.5"},
   {"leftBeforeSeenHours","-3"},{"leftBeforeSeenHours","99999"},{"earlyDeathHours","0"},{"lateDeathHours","721"},{"diagnosisCodeSystem","ICD-9"},
   {"deliveryCodePrefixes","O80,,O81"},{"deliveryCodePrefixes","O8%"},{"deliveryCodePrefixes","O80' OR '1"},{"obstetricCodePrefixes","O,O"},{"censusMethod","NOON"}};
  for(String[] b:bad){
   var e=assertThrows(IllegalArgumentException.class,()->read(b[0],b[1]),b[0]+"="+b[1]);
   assertTrue(e.getMessage().contains(b[0]),e.getMessage());
  }
  assertThrows(IllegalArgumentException.class,()->read("earlyDeathHours","48","lateDeathHours","48"),"the second limit must be after the first");
  assertThrows(IllegalArgumentException.class,()->read("earlyDeathHours","60"),"60 is after the default second limit of 48");
  var unknown=assertThrows(IllegalArgumentException.class,()->read("ageBands","0-4"));
  assertTrue(unknown.getMessage().contains("ageBands"));
 }

 @Test void theAreasUseTheRulesTheyAreGiven(){
  var s=read("newVisitRule","EVER");
  assertEquals(8,StatisticsAreas.all(s).size());
  assertEquals(List.of("outpatient","triage","inpatient","mortality","maternity","laboratory","imaging","quality"),StatisticsAreas.all(s).stream().map(StatArea::key).toList());
 }
}
