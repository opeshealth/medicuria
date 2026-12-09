package org.medicuria.operations.billing;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** The bed-day rule of the inpatient folio, without a database. Times, zone and census hour are test values, not hospital policy. */
final class BedDaysTest {
 private static final ZoneId Z=ZoneId.of("Africa/Douala");
 private static final UUID P=UUID.randomUUID(),E=UUID.randomUUID(),P2=UUID.randomUUID(),E2=UUID.randomUUID();
 private static Instant at(String local){return LocalDateTime.parse(local).atZone(Z).toInstant();}
 private static BedDays.Stay stay(UUID p,UUID e,String ward,String in,String out,String reason){
  return new BedDays.Stay(UUID.randomUUID(),p,e,ward,"Ward "+ward,at(in),out==null?null:at(out),out==null?null:reason);
 }
 private static final Instant FLOOR=at("2026-01-01T00:00");

 @Test void one_day_per_census_covered_by_the_stay(){
  var days=BedDays.plan(List.of(stay(P,E,"MED","2026-03-01T14:00","2026-03-04T10:00","DISCHARGED")),Z,0,true,FLOOR,at("2026-03-10T00:00"));
  assertEquals(List.of(LocalDate.parse("2026-03-02"),LocalDate.parse("2026-03-03"),LocalDate.parse("2026-03-04")),days.stream().map(BedDays.Day::date).toList());
  assertTrue(days.stream().allMatch(d->d.wardCode().equals("MED")&&d.encounter().equals(E)));
 }
 @Test void an_open_stay_accrues_up_to_now_only(){
  var days=BedDays.plan(List.of(stay(P,E,"MED","2026-03-01T14:00",null,null)),Z,0,true,FLOOR,at("2026-03-03T08:00"));
  assertEquals(2,days.size());
 }
 @Test void the_census_hour_is_the_hospital_setting(){
  var s=List.of(stay(P,E,"MED","2026-03-01T14:00","2026-03-02T11:00","DISCHARGED"));
  assertEquals(1,BedDays.plan(s,Z,0,false,FLOOR,at("2026-03-10T00:00")).size());
  assertEquals(0,BedDays.plan(s,Z,12,false,FLOOR,at("2026-03-10T00:00")).size());
 }
 @Test void a_transfer_never_charges_a_day_twice_and_the_census_ward_names_the_day(){
  var a=stay(P,E,"MED","2026-03-01T14:00","2026-03-02T09:00","TRANSFERRED");
  var b=stay(P,E,"ICU","2026-03-02T09:00","2026-03-04T10:00","DISCHARGED");
  var days=BedDays.plan(List.of(a,b),Z,0,true,FLOOR,at("2026-03-10T00:00"));
  assertEquals(3,days.size());
  assertEquals("MED",days.get(0).wardCode());
  assertEquals("ICU",days.get(1).wardCode());
  assertEquals(days.size(),days.stream().map(BedDays.Day::ref).distinct().count());
 }
 @Test void a_stay_assigned_in_error_is_never_charged(){
  var days=BedDays.plan(List.of(stay(P,E,"MED","2026-03-01T14:00","2026-03-03T10:00","ASSIGNED_IN_ERROR")),Z,0,true,FLOOR,at("2026-03-10T00:00"));
  assertTrue(days.isEmpty());
 }
 @Test void a_day_case_gets_the_minimum_day_only_when_kept_and_only_after_discharge(){
  var done=stay(P,E,"DAY","2026-03-01T08:00","2026-03-01T17:00","DISCHARGED");
  assertEquals(1,BedDays.plan(List.of(done),Z,0,true,FLOOR,at("2026-03-02T00:00")).size());
  assertEquals(0,BedDays.plan(List.of(done),Z,0,false,FLOOR,at("2026-03-02T00:00")).size());
  assertEquals(0,BedDays.plan(List.of(stay(P,E,"DAY","2026-03-01T08:00",null,null)),Z,0,true,FLOOR,at("2026-03-01T17:00")).size());
 }
 @Test void the_reference_is_per_patient_and_day_so_a_second_run_changes_nothing(){
  var s=List.of(stay(P,E,"MED","2026-03-01T14:00",null,null),stay(P2,E2,"MED","2026-03-01T15:00",null,null));
  var first=BedDays.plan(s,Z,0,true,FLOOR,at("2026-03-03T08:00"));
  var again=BedDays.plan(s,Z,0,true,FLOOR,at("2026-03-03T09:00"));
  assertEquals(first.stream().map(BedDays.Day::ref).toList(),again.stream().map(BedDays.Day::ref).toList());
  assertEquals(4,first.stream().map(BedDays.Day::ref).distinct().count());
 }
 @Test void nothing_before_the_start_of_automatic_capture_is_billed(){
  var days=BedDays.plan(List.of(stay(P,E,"MED","2026-03-01T14:00","2026-03-05T10:00","DISCHARGED")),Z,0,true,at("2026-03-04T00:00"),at("2026-03-10T00:00"));
  assertEquals(List.of(LocalDate.parse("2026-03-04"),LocalDate.parse("2026-03-05")),days.stream().map(BedDays.Day::date).toList());
 }
 @Test void a_census_hour_outside_the_day_is_refused(){
  assertThrows(IllegalArgumentException.class,()->BedDays.plan(List.of(),Z,24,true,FLOOR,at("2026-03-10T00:00")));
 }
}
