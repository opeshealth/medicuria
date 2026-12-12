package org.medicuria.facility;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.medicuria.safety.ServiceReader;
import org.medicuria.security.TrustedAccessContext;

/** The hospital's time zone as clinical-core reads it: which day an instant falls on, where the zone comes from, and what is refused. No database. */
class FacilityZoneTest {
 private static final UUID TENANT=UUID.fromString("11111111-1111-4111-8111-111111111111"),HOSPITAL=UUID.fromString("22222222-2222-4222-8222-222222222222"),
  OTHER_HOSPITAL=UUID.fromString("33333333-3333-4333-8333-333333333333");
 private static final Instant LATE_EVENING_UTC=Instant.parse("2026-12-11T23:30:00Z");
 private static TrustedAccessContext staffOf(UUID facility){return new TrustedAccessContext(TENANT,facility,UUID.randomUUID(),Set.of(),Set.of());}
 private static final class Ticking extends Clock {
  Instant now=Instant.parse("2026-12-11T08:00:00Z");
  @Override public Instant instant(){return now;}
  @Override public ZoneId getZone(){return ZoneOffset.UTC;}
  @Override public Clock withZone(ZoneId z){return this;}
 }

 @Test void aPatientArrivingJustAfterLocalMidnightIsCountedOnTheNewDay(){
  var douala=FacilityZone.fixed(ZoneId.of("Africa/Douala"));
  // 23:30 UTC is 00:30 the next day in Douala (UTC+1, no daylight saving).
  assertEquals(LocalDate.of(2026,12,12),douala.today(staffOf(HOSPITAL),LATE_EVENING_UTC));
  assertEquals(LocalDate.of(2026,12,11),douala.today(staffOf(HOSPITAL),Instant.parse("2026-12-11T22:59:59Z")));
  assertEquals(LocalDate.of(2026,12,12),douala.today(staffOf(HOSPITAL),Instant.parse("2026-12-11T23:00:00Z")));
 }

 @Test void aFacilityInAnotherZoneCountsItsOwnDay(){
  assertEquals(LocalDate.of(2026,12,11),FacilityZone.fixed(ZoneId.of("America/Toronto")).today(staffOf(HOSPITAL),LATE_EVENING_UTC));
  assertEquals(LocalDate.of(2026,12,12),FacilityZone.fixed(ZoneId.of("Asia/Tokyo")).today(staffOf(HOSPITAL),LATE_EVENING_UTC));
  assertEquals(LocalDate.of(2026,12,11),FacilityZone.fixed(ZoneId.of("UTC")).today(staffOf(HOSPITAL),LATE_EVENING_UTC));
 }

 @Test void theDeploymentZoneComesFromTheEnvironment(){
  var warnings=new ArrayList<String>();
  assertEquals("Africa/Douala",FacilityZone.deployment(Map.of(FacilityZone.SETTING,"Africa/Douala")::get,warnings).getId());
  assertEquals(" Africa/Douala ".strip(),FacilityZone.deployment(Map.of(FacilityZone.SETTING," Africa/Douala ")::get,warnings).getId());
  assertTrue(warnings.isEmpty(),warnings.toString());
 }

 @Test void anUnknownZoneRefusesStartUpAndSaysWhichSettingAndWhichValue(){
  for(String bad:List.of("Africa/Duala","+01:00","GMT+1","Douala","WAT","africa/douala")){
   var refused=assertThrows(IllegalArgumentException.class,()->FacilityZone.deployment(Map.of(FacilityZone.SETTING,bad)::get,new ArrayList<>()),bad);
   assertTrue(refused.getMessage().contains(FacilityZone.SETTING),refused.getMessage());
   assertTrue(refused.getMessage().contains(bad),refused.getMessage());
   assertTrue(refused.getMessage().contains("IANA"),refused.getMessage());
  }
  // A value that could not be a zone id is never echoed.
  var hostile=assertThrows(IllegalArgumentException.class,()->FacilityZone.deployment(Map.of(FacilityZone.SETTING,"<script>\n")::get,new ArrayList<>()));
  assertFalse(hostile.getMessage().contains("<script>"),hostile.getMessage());
 }

 @Test void withoutAnySettingDaysAreCountedInUtcAndAWarningSaysSo(){
  var warnings=new ArrayList<String>();
  assertEquals("UTC",FacilityZone.deployment(k->null,warnings).getId());
  assertEquals("UTC",FacilityZone.deployment(Map.of(FacilityZone.SETTING,"  ")::get,warnings).getId());
  assertEquals(2,warnings.size());
  assertTrue(warnings.get(0).contains(FacilityZone.SETTING)&&warnings.get(0).contains("UTC"),warnings.get(0));
 }

 @Test void theFormerSettingNameStillWorksAndIsReported(){
  var warnings=new ArrayList<String>();
  assertEquals("Africa/Douala",FacilityZone.deployment(Map.of(FacilityZone.FORMER_SETTING,"Africa/Douala")::get,warnings).getId());
  assertEquals(1,warnings.size());
  assertTrue(warnings.get(0).contains(FacilityZone.FORMER_SETTING)&&warnings.get(0).contains(FacilityZone.SETTING),warnings.get(0));
  // The current name wins, and a wrong value under the former name is refused under that name.
  assertEquals("Africa/Lagos",FacilityZone.deployment(Map.of(FacilityZone.SETTING,"Africa/Lagos",FacilityZone.FORMER_SETTING,"Africa/Douala")::get,new ArrayList<>()).getId());
  var refused=assertThrows(IllegalArgumentException.class,()->FacilityZone.deployment(Map.of(FacilityZone.FORMER_SETTING,"Nowhere/Town")::get,new ArrayList<>()));
  assertTrue(refused.getMessage().contains(FacilityZone.FORMER_SETTING),refused.getMessage());
 }

 @Test void theHospitalsOwnSettingWinsOverTheDeploymentZone(){
  FacilityZone.Hospital settings=actor->actor.facilityId().equals(HOSPITAL)?Optional.of(ZoneId.of("Africa/Douala")):Optional.empty();
  var zone=FacilityZone.of(ZoneId.of("UTC"),settings,new Ticking());
  assertEquals("Africa/Douala",zone.of(staffOf(HOSPITAL)).getId());
  assertEquals(LocalDate.of(2026,12,12),zone.today(staffOf(HOSPITAL),LATE_EVENING_UTC));
  // A hospital that has not set its zone keeps the deployment's.
  assertEquals("UTC",zone.of(staffOf(OTHER_HOSPITAL)).getId());
  assertEquals(LocalDate.of(2026,12,11),zone.today(staffOf(OTHER_HOSPITAL),LATE_EVENING_UTC));
 }

 @Test void aChangeByTheHospitalIsSeenWithinAMinuteWithoutRestart(){
  var clock=new Ticking();var reads=new AtomicInteger();var set=new String[]{"Africa/Douala"};
  var zone=FacilityZone.of(ZoneId.of("UTC"),actor->{reads.incrementAndGet();return Optional.of(ZoneId.of(set[0]));},clock);
  assertEquals("Africa/Douala",zone.of(staffOf(HOSPITAL)).getId());
  set[0]="Asia/Tokyo";
  clock.now=clock.now.plusSeconds(59);
  assertEquals("Africa/Douala",zone.of(staffOf(HOSPITAL)).getId());
  assertEquals(1,reads.get());
  clock.now=clock.now.plusSeconds(1);
  assertEquals("Asia/Tokyo",zone.of(staffOf(HOSPITAL)).getId());
  assertEquals(2,reads.get());
 }

 @Test void whileTheSettingCannotBeReadTheLastZoneStaysAndTheReadIsTriedAgain(){
  var clock=new Ticking();var reads=new AtomicInteger();var down=new boolean[]{true};
  var zone=FacilityZone.of(ZoneId.of("UTC"),actor->{reads.incrementAndGet();if(down[0])throw new IllegalStateException("unavailable");return Optional.of(ZoneId.of("Africa/Douala"));},clock);
  // Never read: the deployment's zone, and no second attempt before the retry time.
  assertEquals("UTC",zone.of(staffOf(HOSPITAL)).getId());
  assertEquals("UTC",zone.of(staffOf(HOSPITAL)).getId());
  assertEquals(1,reads.get());
  down[0]=false;clock.now=clock.now.plusSeconds(10);
  assertEquals("Africa/Douala",zone.of(staffOf(HOSPITAL)).getId());
  // Read once, then unreachable: the zone already read stays in use.
  down[0]=true;clock.now=clock.now.plusSeconds(60);
  assertEquals("Africa/Douala",zone.of(staffOf(HOSPITAL)).getId());
  assertEquals(3,reads.get());
 }

 @Test void theSchedulingAnswerIsReadStrictly(){
  var asked=new ArrayList<String>();var answer=new Object[1];
  ServiceReader m02=(actor,path)->{asked.add(path);return Optional.ofNullable(answer[0]);};
  var settings=FacilityZone.scheduling(m02);
  answer[0]=Map.of("configured",true,"timeZone","Africa/Douala","version",3L);
  assertEquals(Optional.of(ZoneId.of("Africa/Douala")),settings.read(staffOf(HOSPITAL)));
  assertEquals(List.of("/api/v1/scheduling/facility/settings"),asked);
  answer[0]=Map.of("configured",false);
  assertEquals(Optional.empty(),settings.read(staffOf(HOSPITAL)));
  // Anything else is an unreadable answer, never a zone and never "not set".
  for(Object bad:new Object[]{null,"Africa/Douala",Map.of(),Map.of("configured","true","timeZone","Africa/Douala"),Map.of("configured",true),Map.of("configured",true,"timeZone","Nowhere/Town"),Map.of("configured",true,"timeZone","+01:00")}){
   answer[0]=bad;
   assertThrows(RuntimeException.class,()->settings.read(staffOf(HOSPITAL)),String.valueOf(bad));
  }
 }

 @Test void withoutTheConnectionTheDeploymentZoneAppliesAndAWarningSaysTheHospitalSettingIsNotRead(){
  var warnings=new ArrayList<String>();
  var zone=FacilityZone.configured(Map.of(FacilityZone.SETTING,"Africa/Douala")::get,UUID.randomUUID(),TENANT,new Ticking(),warnings);
  assertEquals("Africa/Douala",zone.of(staffOf(HOSPITAL)).getId());
  assertEquals(1,warnings.size());
  assertTrue(warnings.get(0).contains(FacilityZone.CONNECTION),warnings.get(0));
 }

 @Test void anIncompleteConnectionRefusesStartUp(){
  var env=Map.of(FacilityZone.SETTING,"Africa/Douala",FacilityZone.CONNECTION+"ORIGIN","https://scheduling.invalid");
  var refused=assertThrows(IllegalArgumentException.class,()->FacilityZone.configured(env::get,UUID.randomUUID(),TENANT,new Ticking(),new ArrayList<>()));
  assertTrue(refused.getMessage().contains(FacilityZone.CONNECTION),refused.getMessage());
  // A deployment that names no cell or tenant cannot ask for a facility-bound token.
  assertThrows(IllegalArgumentException.class,()->FacilityZone.configured(env::get,null,null,new Ticking(),new ArrayList<>()));
 }
}
