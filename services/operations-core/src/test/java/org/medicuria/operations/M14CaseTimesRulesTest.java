package org.medicuria.operations;

import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.medicuria.operations.domain.WorkflowViolation;
import static org.junit.jupiter.api.Assertions.*;

/** Pure rules of the theatre case times (drawing 13-theatre.html "Record times", V1069): parsing, order and refusal statuses. */
final class M14CaseTimesRulesTest {
 private static String code(Runnable r){return assertThrows(WorkflowViolation.class,r::run).getMessage();}
 private static final Instant T0=Instant.parse("2026-12-19T08:00:00Z"),T1=Instant.parse("2026-12-19T08:20:00Z"),T2=Instant.parse("2026-12-19T09:10:00Z"),T3=Instant.parse("2026-12-19T09:25:00Z");

 @Test void anaesthesiaStartIsRequiredAndOthersAreOptional(){
  assertEquals("invalid_anaesthesia_start",code(()->M14CaseRecordsService.instant(null,"anaesthesia_start",true)));
  assertEquals("invalid_anaesthesia_start",code(()->M14CaseRecordsService.instant(" ","anaesthesia_start",true)));
  assertNull(M14CaseRecordsService.instant(null,"incision",false));
  assertEquals("invalid_incision",code(()->M14CaseRecordsService.instant("10:20","incision",false)));
  assertEquals(T0,M14CaseRecordsService.instant("2026-12-19T08:00:00Z","anaesthesia_start",true));
 }

 @Test void timesMustFollowEachOther(){
  assertDoesNotThrow(()->M14CaseRecordsService.requireInOrder(T0,T1,T2,T3));
  assertDoesNotThrow(()->M14CaseRecordsService.requireInOrder(T0,null,null,T3));
  assertDoesNotThrow(()->M14CaseRecordsService.requireInOrder(T0,T0,null,null));
  assertEquals("m14_times_out_of_order",code(()->M14CaseRecordsService.requireInOrder(T1,T0,null,null)));
  assertEquals("m14_times_out_of_order",code(()->M14CaseRecordsService.requireInOrder(T0,null,T3,T2)));
 }

 @Test void refusalsAreUnprocessable(){
  assertEquals(HttpStatus.UNPROCESSABLE_ENTITY,M14CssdApi.status("m14_times_out_of_order"));
  assertEquals(HttpStatus.UNPROCESSABLE_ENTITY,M14CssdApi.status("m14_times_wrong_case_state"));
 }
 /** Drawn "A second person approves" (V1070): an M14 setting, off by default (extra approvals default to OFF). */
 @Test void theatreSecondPersonIsASettingOffByDefault(){
  assertTrue(FacilitySettings.SECOND_PERSON_SETTING.contains("M14"));
  var spec=FacilitySettings.SPECS.get("M14").stream().filter(x->x.key().equals("settings_second_person")).findFirst().orElseThrow();
  assertEquals(0L,((Number)spec.fallback()).longValue());
 }
 /** "Time between two cases" (V1072): a booking that ends less than the turnover before the next one clashes. */
 @Test void turnoverGapCountsAsAClash(){
  assertFalse(M14Service.clashes(T0,T1,T1,T2,0));
  assertTrue(M14Service.clashes(T0,T1,T1,T2,30));
  assertFalse(M14Service.clashes(T0,T1,T1.plusSeconds(1800),T3,30));
  assertTrue(M14Service.clashes(T1,T2,T0,T1,30));
 }
 /** "Recovery score needed to leave" (V1072). */
 @Test void recoveryScoreGatesLeaving(){
  assertEquals("m14_recovery_score_missing",code(()->M14Service.requireScore(null,9)));
  assertEquals("m14_recovery_score_too_low",code(()->M14Service.requireScore(8,9)));
  assertDoesNotThrow(()->M14Service.requireScore(9,9));
  assertEquals(HttpStatus.UNPROCESSABLE_ENTITY,M14Api.status("m14_recovery_score_too_low"));
  assertEquals(HttpStatus.CONFLICT,M14Api.status("m14_room_turnover_conflict"));
 }
 /** "Scrub and circulating are two people." (V1073). */
 @Test void scrubAndCirculatingAreTwoPeople(){
  assertEquals("m14_scrub_and_circulating_differ",code(()->M14Service.requireTwoNurses("CIRCULATING_NURSE",java.util.List.of("SCRUB_NURSE"))));
  assertEquals("m14_scrub_and_circulating_differ",code(()->M14Service.requireTwoNurses("SCRUB_NURSE",java.util.List.of("CIRCULATING_NURSE"))));
  assertDoesNotThrow(()->M14Service.requireTwoNurses("ASSISTANT",java.util.List.of("SCRUB_NURSE")));
  assertEquals(HttpStatus.UNPROCESSABLE_ENTITY,M14Api.status("m14_scrub_and_circulating_differ"));
 }
 /** The four drawn settings rows ship industry defaults. */
 @Test void drawnSettingsRowsHaveDefaults(){
  var m14=FacilitySettings.SPECS.get("M14");
  java.util.function.Function<String,Long> d=k->((Number)m14.stream().filter(x->x.key().equals(k)).findFirst().orElseThrow().fallback()).longValue();
  assertEquals(30L,d.apply("theatre_turnover_minutes"));assertEquals(9L,d.apply("theatre_recovery_score_to_leave"));assertEquals(24L,d.apply("theatre_consent_exception_confirm_hours"));
  assertTrue(m14.stream().anyMatch(x->x.key().equals("theatre_team_roles")));
 }
}
