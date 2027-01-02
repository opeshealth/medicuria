package org.medicuria.operations;

import java.time.LocalDate;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.medicuria.operations.domain.WorkflowViolation;
import static org.junit.jupiter.api.Assertions.*;

/** Pure rules of theatre sterilisation (no database): the drawn order of a set, steriliser readiness, request validation and refusal statuses. */
final class M14CssdRulesTest {
 private static final LocalDate TODAY=LocalDate.of(2026,12,19);
 private static String code(Runnable r){return assertThrows(WorkflowViolation.class,r::run).getMessage();}

 @Test void registerOffsetIsBounded(){
  assertEquals(0,M14CssdRules.offset(null));
  assertEquals(200,M14CssdRules.offset(200));
  assertEquals("invalid_offset",code(()->M14CssdRules.offset(-1)));
  assertEquals("invalid_offset",code(()->M14CssdRules.offset(1_000_001)));
  assertEquals(HttpStatus.BAD_REQUEST,M14CssdApi.status("invalid_offset"));
 }

 @Test void aSetFollowsOnlyTheDrawnOrder(){
  assertEquals("CLEANED",M14CssdRules.advanceAction("DIRTY","CLEAN",null,TODAY,null));
  assertEquals("PACKED",M14CssdRules.advanceAction("CLEAN","PACKED",null,TODAY,true));
  assertEquals("ISSUED",M14CssdRules.advanceAction("STERILE","ISSUED",TODAY,TODAY,null));
  assertEquals("RETURNED",M14CssdRules.advanceAction("ISSUED","DIRTY",TODAY,TODAY,null));
  assertEquals("RETURNED",M14CssdRules.advanceAction("QUARANTINE","DIRTY",null,TODAY,null));
  assertEquals("m14_cssd_invalid_set_transition",code(()->M14CssdRules.advanceAction("DIRTY","PACKED",null,TODAY,true)));
  assertEquals("m14_cssd_invalid_set_transition",code(()->M14CssdRules.advanceAction("PACKED","ISSUED",null,TODAY,null)));
  assertEquals("m14_cssd_invalid_set_transition",code(()->M14CssdRules.advanceAction("LOADED","DIRTY",null,TODAY,null)));
  assertEquals("m14_cssd_invalid_set_transition",code(()->M14CssdRules.advanceAction("STERILE","DIRTY",TODAY,TODAY,null)),"an in-date sterile set is not sent back");
  assertEquals("invalid_target_state",code(()->M14CssdRules.advanceAction("PACKED","STERILE",null,TODAY,null)),"STERILE is reached only through a released cycle");
  assertEquals("invalid_target_state",code(()->M14CssdRules.advanceAction("PACKED","LOADED",null,TODAY,null)));
 }
 @Test void packingNeedsACompleteCount(){
  assertEquals("m14_cssd_count_not_complete",code(()->M14CssdRules.advanceAction("CLEAN","PACKED",null,TODAY,null)));
  assertEquals("m14_cssd_count_not_complete",code(()->M14CssdRules.advanceAction("CLEAN","PACKED",null,TODAY,false)));
 }
 @Test void anExpiredSetIsNeverIssuedAndGoesBackToCleaning(){
  LocalDate yesterday=TODAY.minusDays(1);
  assertEquals("m14_cssd_set_expired",code(()->M14CssdRules.advanceAction("STERILE","ISSUED",yesterday,TODAY,null)));
  assertEquals("m14_cssd_set_not_sterile",code(()->M14CssdRules.advanceAction("STERILE","ISSUED",null,TODAY,null)));
  assertEquals("RETURNED",M14CssdRules.advanceAction("STERILE","DIRTY",yesterday,TODAY,null));
 }
 @Test void aSteriliserStartsACycleOnlyWhenUsable(){
  M14CssdRules.requireUsable("IN_SERVICE",TODAY,TODAY,"PASS",TODAY,true);
  M14CssdRules.requireUsable("IN_SERVICE",TODAY,null,null,TODAY,false);
  assertEquals("m14_cssd_steriliser_out_of_service",code(()->M14CssdRules.requireUsable("OUT_OF_SERVICE",TODAY,TODAY,"PASS",TODAY,true)));
  assertEquals("m14_cssd_maintenance_overdue",code(()->M14CssdRules.requireUsable("IN_SERVICE",TODAY.minusDays(1),TODAY,"PASS",TODAY,true)));
  assertEquals("m14_cssd_daily_test_missing",code(()->M14CssdRules.requireUsable("IN_SERVICE",TODAY,TODAY.minusDays(1),"PASS",TODAY,true)));
  assertEquals("m14_cssd_daily_test_missing",code(()->M14CssdRules.requireUsable("IN_SERVICE",TODAY,TODAY,"FAIL",TODAY,true)));
 }
 @Test void requestBodiesAreValidated(){
  assertEquals("invalid_sets",code(()->M14CssdRules.setIds(List.of())));
  UUID u=UUID.randomUUID();
  assertEquals("invalid_sets",code(()->M14CssdRules.setIds(List.of(u.toString(),u.toString()))));
  assertEquals(List.of(u),M14CssdRules.setIds(List.of(u.toString())));
  assertEquals("invalid_programme",code(()->M14CssdRules.code("prevac 134","invalid_programme")));
  assertEquals("PREVAC_134",M14CssdRules.code("PREVAC_134","invalid_programme"));
  assertEquals("invalid_pieces",code(()->M14CssdRules.whole(0,"invalid_pieces",1,500)));
  assertEquals("invalid_pieces",code(()->M14CssdRules.whole(2.5,"invalid_pieces",1,500)));
  assertEquals("invalid_temperature",code(()->M14CssdRules.measure(Double.NaN,"invalid_temperature",0,200)));
  assertEquals("invalid_temperature",code(()->M14CssdRules.measure("134","invalid_temperature",0,200)));
  assertEquals(0,new java.math.BigDecimal("134.5").compareTo(M14CssdRules.measure(134.5,"invalid_temperature",0,200)));
  assertEquals("invalid_version",code(()->M14CssdRules.expectedVersion(0)));
  assertEquals("invalid_limit",code(()->M14CssdRules.limit(201)));
  assertEquals(100,M14CssdRules.limit(null));
  assertEquals("invalid_reason",code(()->M14CssdRules.text("short","invalid_reason",8,500)));
  assertNull(M14CssdRules.optionalText("  ","invalid_note",500));
 }
 @Test void refusalsKeepStableStatuses(){
  assertEquals(HttpStatus.UNPROCESSABLE_ENTITY,M14CssdApi.status("m14_cssd_second_person_required"));
  assertEquals(HttpStatus.UNPROCESSABLE_ENTITY,M14CssdApi.status("m14_cssd_daily_test_missing"));
  assertEquals(HttpStatus.UNPROCESSABLE_ENTITY,M14CssdApi.status("m14_cssd_set_not_sterile"));
  assertEquals(HttpStatus.UNPROCESSABLE_ENTITY,M14CssdApi.status("m14_cssd_set_expired"));
  assertEquals(HttpStatus.CONFLICT,M14CssdApi.status("m14_cssd_invalid_cycle_transition"));
  assertEquals(HttpStatus.CONFLICT,M14CssdApi.status("m14_cssd_set_already_reserved"));
  assertEquals(HttpStatus.CONFLICT,M14CssdApi.status("stale_version"));
  assertEquals(HttpStatus.NOT_FOUND,M14CssdApi.status("not_found"));
  assertEquals(HttpStatus.BAD_REQUEST,M14CssdApi.status("invalid_sets"));
  assertEquals(HttpStatus.FORBIDDEN,M14CssdApi.status("capability_denied"));
 }
 @Test void aFailedBiologicalTestStopsTheSteriliserUntilOnePassesUnlessTheHospitalOnlyWarns(){
  assertEquals("m14_cssd_biological_test_failed",code(()->M14CssdRules.requireBiologicalTest("FAIL",true)));
  M14CssdRules.requireBiologicalTest("PASS",true);
  M14CssdRules.requireBiologicalTest(null,true);
  M14CssdRules.requireBiologicalTest("FAIL",false);
  assertEquals(HttpStatus.UNPROCESSABLE_ENTITY,M14CssdApi.status("m14_cssd_biological_test_failed"));
  assertEquals("m14_cssd_set_to_check_again",code(()->M14CssdRules.requireNotToCheckAgain(true,true,null)));
  M14CssdRules.requireNotToCheckAgain(true,true,"Bleeding patient, no other set");
  M14CssdRules.requireNotToCheckAgain(true,false,null);
  M14CssdRules.requireNotToCheckAgain(false,true,null);
  assertEquals(HttpStatus.UNPROCESSABLE_ENTITY,M14CssdApi.status("m14_cssd_set_to_check_again"));
  assertEquals(1L,FacilitySettings.safeValue("cssd_failed_biological_test_stops_steriliser"),"switching it off takes two people");
 }
 @Test void theMessageToTheTheatreLeadNamesUsedSetsAndNeverAPatient(){
  Map<String,Object> operation=Map.of("used",true,"scheduledStart","2026-03-01T23:30:00Z","roomCode","R1","patientRef","ext-pt-secret");
  String text=M14CssdService.checkMessage("Autoclave 1",List.of(Map.of("setCode","SET-0001","operations",List.of(operation)),
   Map.of("setCode","SET-0002","operations",List.of(Map.of("used",false,"roomCode","R2")))),java.time.ZoneId.of("Africa/Douala"));
  assertTrue(text.contains("2 to check again")&&text.contains("SET-0001 (2026-03-02 R1)"),text);
  assertFalse(text.contains("SET-0002")||text.contains("secret"),text);
 }
 @Test void sterilisationSettingsShipWithDefaults(){
  var specs=FacilitySettings.SPECS.get("M14");
  assertNotNull(specs);
  var keys=specs.stream().map(SettingSpec::key).toList();
  // The drawn theatre settings (V781, V1070, V1072/V1073, then the team, first count, allergy tick and menu ones) were added after the CSSD three; the incident kinds stay last.
  assertEquals(List.of("emergency_exception_decision_jobs","cssd_programmes","cssd_sterile_shelf_life_days","cssd_daily_test_required","theatre_list_start_minutes",
   "cssd_set_max_pieces","cssd_release_needs_second_person","cssd_failed_biological_test_stops_steriliser","recovery_handover_needs_second_person","settings_second_person","theatre_turnover_minutes","theatre_recovery_score_to_leave",
   "theatre_consent_exception_confirm_hours","theatre_exception_before_confirmation","theatre_emergency_may_displace","theatre_operating_doctor_runs_case","theatre_team_roles","m14_consent_valid_days",
   "theatre_team_before_entry","theatre_first_count_before_incision","theatre_readiness_check","theatre_medicine_allergy_tick","theatre_ward_manager_menu",
   "theatre_incident_kinds"),keys);
  // The patient-safety checks ship switched on; only an administrator can turn one off.
  for(String check:List.of("cssd_failed_biological_test_stops_steriliser","theatre_team_before_entry","theatre_first_count_before_incision","theatre_readiness_check","theatre_medicine_allergy_tick"))
   assertEquals(1L,((Number)specs.get(keys.indexOf(check)).fallback()).longValue(),check);
  assertTrue(specs.get(keys.indexOf("theatre_incident_kinds")).locked().contains("OTHER"));
  assertEquals(30L,((Number)specs.get(keys.indexOf("cssd_sterile_shelf_life_days")).fallback()).longValue());
  assertEquals(1L,((Number)specs.get(keys.indexOf("cssd_daily_test_required")).fallback()).longValue());
  assertEquals(Set.of("PREVAC_134","PREVAC_121","GRAVITY_121"),SettingSpec.codesOf(specs.get(keys.indexOf("cssd_programmes")).fallback()));
 }
}
