package org.medicuria.facility;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** V494 nurse shift assignment rules that need no database: the shift window, the end reason, the routes and the refusal statuses. */
class NurseShiftAssignmentRulesTest {
 private static final Instant NOW=Instant.parse("2026-12-09T08:00:00Z");
 private static NurseShiftAssignmentJdbc.Assign window(Instant start,Instant end){return new NurseShiftAssignmentJdbc.Assign(UUID.randomUUID(),UUID.randomUUID(),null,start,end);}
 private static void invalid(NurseShiftAssignmentJdbc.Assign w){assertEquals("invalid_input",assertThrows(BedOccupancyJdbc.Refused.class,()->NurseShiftAssignmentJdbc.validate(w,NOW)).code());}

 @Test void aShiftEndsAfterItStartsLastsAtMostADayAndIsNotOver(){
  assertDoesNotThrow(()->NurseShiftAssignmentJdbc.validate(window(NOW.minus(Duration.ofHours(1)),NOW.plus(Duration.ofHours(11))),NOW));
  assertDoesNotThrow(()->NurseShiftAssignmentJdbc.validate(window(NOW,NOW.plus(Duration.ofHours(24))),NOW));
  invalid(window(NOW,NOW.plus(Duration.ofHours(24)).plusSeconds(1)));
  invalid(window(NOW,NOW));
  invalid(window(NOW.plus(Duration.ofHours(2)),NOW.plus(Duration.ofHours(1))));
  invalid(window(NOW.minus(Duration.ofHours(12)),NOW));
  invalid(window(NOW.plus(Duration.ofDays(14)).plusSeconds(1),NOW.plus(Duration.ofDays(14)).plus(Duration.ofHours(8))));
  invalid(new NurseShiftAssignmentJdbc.Assign(UUID.randomUUID(),null,null,NOW,NOW.plusSeconds(60)));
  invalid(new NurseShiftAssignmentJdbc.Assign(null,UUID.randomUUID(),null,NOW,NOW.plusSeconds(60)));
 }
 /** The hospital chooses how far ahead it plans (V1544); one assignment still lasts at most a day. */
 @Test void aHospitalThatPlansItsMonthMayAssignThirtyDaysAhead(){
  var far=window(NOW.plus(Duration.ofDays(30)),NOW.plus(Duration.ofDays(30)).plus(Duration.ofHours(8)));
  invalid(far);
  assertDoesNotThrow(()->NurseShiftAssignmentJdbc.validate(far,NOW,Duration.ofDays(31)));
  var twoDays=window(NOW,NOW.plus(Duration.ofHours(48)));
  assertThrows(BedOccupancyJdbc.Refused.class,()->NurseShiftAssignmentJdbc.validate(twoDays,NOW,Duration.ofDays(31)));
 }
 @Test void instantsAreIsoOnly(){
  assertEquals(NOW,NurseShiftAssignmentJdbc.instant("2026-12-09T08:00:00Z"));
  for(Object bad:new Object[]{"2026-12-09 08:00","tomorrow",42L,null,"x".repeat(41)})
   assertThrows(BedOccupancyJdbc.Refused.class,()->NurseShiftAssignmentJdbc.instant(bad),String.valueOf(bad));
 }
 @Test void anEndReasonIsGivenAndBounded(){
  assertEquals("Sent home sick",NurseShiftAssignmentJdbc.reason("  Sent home sick "));
  for(String bad:new String[]{null,"","ab","x".repeat(301),"line\nbreak"})
   assertEquals("invalid_reason",assertThrows(BedOccupancyJdbc.Refused.class,()->NurseShiftAssignmentJdbc.reason(bad)).code());
 }
 @Test void theHandlerOwnsOnlyItsRoutes(){
  String id="0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
  assertTrue(NurseShiftAssignmentHttpHandler.handles("/api/v1/clinical/nurse-assignments/mine"));
  assertTrue(NurseShiftAssignmentHttpHandler.handles("/api/v1/clinical/wards/"+id+"/nurse-assignments"));
  assertTrue(NurseShiftAssignmentHttpHandler.handles("/api/v1/clinical/nurse-assignments/"+id+"/end"));
  assertFalse(NurseShiftAssignmentHttpHandler.handles("/api/v1/clinical/nurse-assignments/"+id));
  assertFalse(NurseShiftAssignmentHttpHandler.handles("/api/v1/clinical/wards/"+id+"/beds"));
  assertFalse(BedOccupancyHttpHandler.handles("/api/v1/clinical/wards/"+id+"/nurse-assignments"),"the beds handler does not take these routes");
 }
 @Test void refusalsMapToStableStatuses(){
  assertEquals(403,NurseShiftAssignmentHttpHandler.statusFor("permission_denied"));
  assertEquals(404,NurseShiftAssignmentHttpHandler.statusFor("not_found"));
  for(String c:new String[]{"already_assigned","already_ended","command_id_reused","conflict","ward_closed"})assertEquals(409,NurseShiftAssignmentHttpHandler.statusFor(c),c);
  assertEquals(422,NurseShiftAssignmentHttpHandler.statusFor("invalid_input"));
  assertEquals(503,NurseShiftAssignmentHttpHandler.statusFor("unavailable"));
 }
}
