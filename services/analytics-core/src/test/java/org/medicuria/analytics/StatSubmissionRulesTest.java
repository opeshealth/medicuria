package org.medicuria.analytics;

import static org.junit.jupiter.api.Assertions.*;

import java.time.LocalDate;
import java.util.*;
import org.junit.jupiter.api.Test;

/** Pure rules of the statistician's templates, identity settings and DHIS2 periods. No database. Every identifier here is a SYNTHETIC fixture. */
class StatSubmissionRulesTest {
 static Map<String,Object> bi(String en,String fr){return Map.of("en",en,"fr",fr);}
 /** A small valid layout: one row with a single cell, one row with two columns, one row without a source. */
 static Map<String,Object> layout(){
  return Db.m("key","rma-synthetic","version","1","title",bi("Synthetic monthly form","Formulaire mensuel fictif"),"official",false,"note",bi("Synthetic fixture","Jeu d'essai fictif"),
   "facilityFields",List.of(Db.m("id","facility_name","label",bi("Health facility","Formation sanitaire"))),
   "sections",List.of(Db.m("id","inpatient","title",bi("Inpatient","Hospitalisation"),"rows",List.of(
    Db.m("id","inp_admissions","label",bi("Admissions","Admissions"),"source",Db.m("area","inpatient","indicator","inpatient.admissions"),"dhis2",Db.m("dataElement","aBcDeFgHiJ1")),
    Db.m("id","inp_discharges","label",bi("Discharges","Sorties"),"source",Db.m("area","inpatient","indicator","inpatient.discharges","breakdown",Db.m("outcome","alive")),
     "columns",List.of(Db.m("id","med","label",bi("Medicine","Médecine"),"breakdown",Db.m("ward","MED"),"dhis2",Db.m("dataElement","bBcDeFgHiJ2","categoryOptionCombo","eBcDeFgHiJ5")),
                       Db.m("id","sur","label",bi("Surgery","Chirurgie"),"breakdown",Db.m("ward","SUR")))),
    Db.m("id","inp_other","label",bi("Other","Autre"),"source",null)))),
   "signatures",List.of(Db.m("role",bi("Prepared by","Établi par"))));
 }
 @SuppressWarnings("unchecked") static Map<String,Object> row(Map<String,Object> layout,int index){
  return ((List<Map<String,Object>>)((List<Map<String,Object>>)layout.get("sections")).getFirst().get("rows")).get(index);
 }
 static List<String> errors(Map<String,Object> layout){
  List<String> errors=new ArrayList<>();StatReportService.cells(layout,"1",errors);return errors;
 }

 @Test void aValidLayoutYieldsOneCellPerRowAndColumnWithItsMergedBreakdownAndMapping(){
  List<String> errors=new ArrayList<>();
  List<StatReportService.Cell> cells=StatReportService.cells(layout(),"1",errors);
  assertEquals(List.of(),errors);
  assertEquals(List.of("inp_admissions/value","inp_discharges/med","inp_discharges/sur","inp_other/value"),cells.stream().map(c->c.row()+"/"+c.column()).toList());
  assertEquals("aBcDeFgHiJ1",cells.get(0).dataElement());assertNull(cells.get(0).categoryOptionCombo());assertEquals(Map.of(),cells.get(0).breakdown());
  assertEquals(Map.of("outcome","alive","ward","MED"),cells.get(1).breakdown(),"the breakdown of the source and of the column are merged");
  assertEquals("eBcDeFgHiJ5",cells.get(1).categoryOptionCombo());assertEquals("inpatient.discharges",cells.get(1).indicator());
  assertNull(cells.get(2).dataElement(),"a cell without a mapping");
  assertFalse(cells.get(3).sourced());assertTrue(cells.get(0).sourced());
 }

 @Test void aLayoutIsRefusedForAnUnknownTopLevelKeyAWrongVersionOrABrokenShapeAndSaysWhere(){
  Map<String,Object> extra=layout();extra.put("script","x");
  assertTrue(errors(extra).stream().anyMatch(e->e.contains("script")),errors(extra).toString());
  Map<String,Object> version=layout();version.put("version","2");
  assertTrue(errors(version).stream().anyMatch(e->e.startsWith("version")),errors(version).toString());
  Map<String,Object> noSections=layout();noSections.put("sections",List.of());
  assertFalse(errors(noSections).isEmpty());
  Map<String,Object> notOfficial=layout();notOfficial.remove("note");
  assertTrue(errors(notOfficial).stream().anyMatch(e->e.startsWith("note")),"a form that is not the official one must say so");
  Map<String,Object> official=layout();official.remove("note");official.put("official",true);
  assertEquals(List.of(),errors(official));
  Map<String,Object> area=layout();row(area,0).put("source",Db.m("area","inpatient","indicator","maternity.deliveries"));
  assertTrue(errors(area).stream().anyMatch(e->e.startsWith("sections[0].rows[0]")),errors(area).toString());
  Map<String,Object> breakdown=layout();row(breakdown,0).put("source",Db.m("area","inpatient","indicator","inpatient.admissions","breakdown",Db.m("patientName","x")));
  assertFalse(errors(breakdown).isEmpty(),"only the breakdown keys of the statistics contract");
  Map<String,Object> duplicate=layout();row(duplicate,2).put("id","inp_admissions");
  assertTrue(errors(duplicate).stream().anyMatch(e->e.contains("duplicate")),errors(duplicate).toString());
  Map<String,Object> unknownNested=layout();row(unknownNested,0).put("printHint","bold");
  assertEquals(List.of(),errors(unknownNested),"keys below the top level are kept and not checked");
 }

 @Test void aDhis2MappingNeedsValidIdentifiersSitsOnTheCellAndIsNeverGivenTwice(){
  Map<String,Object> bad=layout();row(bad,0).put("dhis2",Db.m("dataElement","too-short"));
  assertTrue(errors(bad).stream().anyMatch(e->e.contains("dhis2")),errors(bad).toString());
  Map<String,Object> extraKey=layout();row(extraKey,0).put("dhis2",Db.m("dataElement","aBcDeFgHiJ1","password","x"));
  assertFalse(errors(extraKey).isEmpty(),"nothing but the two identifiers");
  Map<String,Object> badCombo=layout();row(badCombo,0).put("dhis2",Db.m("dataElement","aBcDeFgHiJ1","categoryOptionCombo","1BcDeFgHiJ5"));
  assertFalse(errors(badCombo).isEmpty());
  Map<String,Object> onRowWithColumns=layout();row(onRowWithColumns,1).put("dhis2",Db.m("dataElement","cBcDeFgHiJ3"));
  assertFalse(errors(onRowWithColumns).isEmpty(),"a row with columns carries the mapping on each column");
  Map<String,Object> twice=layout();row(twice,2).put("dhis2",Db.m("dataElement","aBcDeFgHiJ1"));
  assertTrue(errors(twice).stream().anyMatch(e->e.contains("twice")),errors(twice).toString());
  Map<String,Object> sameElementOtherCombo=layout();row(sameElementOtherCombo,2).put("dhis2",Db.m("dataElement","bBcDeFgHiJ2"));
  assertEquals(List.of(),errors(sameElementOtherCombo),"the same data element with another category option combination is another cell");
 }

 @Test void aDhis2PeriodFollowsTheShapeOfTheReportPeriod(){
  assertEquals("202610",StatReportService.dhis2Period(LocalDate.parse("2026-10-01"),LocalDate.parse("2026-10-31")));
  assertEquals("202602",StatReportService.dhis2Period(LocalDate.parse("2026-02-01"),LocalDate.parse("2026-02-28")));
  assertEquals("2026W44",StatReportService.dhis2Period(LocalDate.parse("2026-10-26"),LocalDate.parse("2026-11-01")));
  assertEquals("2026W1",StatReportService.dhis2Period(LocalDate.parse("2025-12-29"),LocalDate.parse("2026-01-04")),"the ISO week-based year, without a leading zero");
  assertEquals("2020W53",StatReportService.dhis2Period(LocalDate.parse("2020-12-28"),LocalDate.parse("2021-01-03")));
  assertEquals("20261105",StatReportService.dhis2Period(LocalDate.parse("2026-11-05"),LocalDate.parse("2026-11-05")));
  assertEquals("2026Q4",StatReportService.dhis2Period(LocalDate.parse("2026-10-01"),LocalDate.parse("2026-12-31")));
  assertEquals("2026",StatReportService.dhis2Period(LocalDate.parse("2026-01-01"),LocalDate.parse("2026-12-31")));
  assertNull(StatReportService.dhis2Period(LocalDate.parse("2026-10-03"),LocalDate.parse("2026-10-20")),"an ad hoc period has no DHIS2 period");
 }

 static SettingSpec spec(String key){return FacilitySettings.SPECS.stream().filter(s->s.key().equals(key)).findFirst().orElseThrow();}
 @Test void identitySettingsAreOptionalTextsWithSafeCharactersAndOneChoice(){
  for(String key:List.of("stat_facility_code","stat_facility_name_on_reports","stat_district","stat_region","stat_dhis2_org_unit","stat_dhis2_dataset_rma",
    "stat_dhis2_dataset_mape","stat_dhis2_dataset_quarterly","stat_dhis2_dataset_annual",
    "stat_preparer_title","stat_approver_title","stat_submitter_title","stat_surveillance_focal_person")){
   SettingSpec s=spec(key);
   assertEquals(SettingSpec.Type.TEXT,s.type(),key);assertEquals("",s.fallback(),key+" ships empty");assertEquals("",s.check("  "),key+" may be emptied");
   assertThrows(IllegalArgumentException.class,()->s.check(12),key);
   assertThrows(IllegalArgumentException.class,()->s.check("<script>alert(1)</script>"),key);
   assertThrows(IllegalArgumentException.class,()->s.check("line\nbreak"),key);
   assertThrows(IllegalArgumentException.class,()->s.check("x".repeat(200)),key);
   assertFalse(s.labelEn().isBlank()||s.labelFr().isBlank(),key);
  }
  assertEquals("HD-0042/A",spec("stat_facility_code").check(" HD-0042/A "));
  assertEquals("Hôpital de district d'essai (annexe)",spec("stat_facility_name_on_reports").check("Hôpital de district d'essai (annexe)"));
  assertEquals("Chef du service des statistiques",spec("stat_preparer_title").check("Chef du service des statistiques"));
  assertEquals("fBcDeFgHiJ6",spec("stat_dhis2_org_unit").check("fBcDeFgHiJ6"));
  assertThrows(IllegalArgumentException.class,()->spec("stat_dhis2_org_unit").check("https://dhis2.example/api"),"an identifier, never an address or a credential");
  assertThrows(IllegalArgumentException.class,()->spec("stat_dhis2_dataset_rma").check("1BcDeFgHiJ6"));
  SettingSpec census=spec("stat_census_method");
  assertEquals(SettingSpec.Type.CHOICE,census.type());assertEquals("EXACT_TIME",census.fallback());
  assertEquals("MIDNIGHT",census.check("MIDNIGHT"));
  assertThrows(IllegalArgumentException.class,()->census.check("NOON"));assertThrows(IllegalArgumentException.class,()->census.check(""));
  assertEquals(List.of("EXACT_TIME","MIDNIGHT"),census.view("EXACT_TIME","EXACT_TIME",0).get("options"));
  assertNotNull(spec("stat_dhis2_org_unit").view("","",0).get("pattern"));
  // nothing that could hold a DHIS2 credential is a setting
  assertTrue(FacilitySettings.SPECS.stream().noneMatch(s->s.key().matches(".*(password|secret|token|credential|username|user_name).*")));
  // the earlier kinds keep their rules
  assertEquals(5L,spec("stat_rma_due_day").check(5));assertThrows(IllegalArgumentException.class,()->spec("stat_rma_due_day").check("5"));
 }
}
