package org.medicuria.auditrelay;

import static org.junit.jupiter.api.Assertions.*;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.auditrelay.Departments.*;
import org.medicuria.auditrelay.Departments.Period; // java.time has a Period too

/**
 * Which department a member of staff belonged to at a given time, from transfers and assignments. The time before the
 * first known transfer stays unknown. Needs no database.
 */
class DepartmentsTest{
 private static final Instant T1=Instant.parse("2026-03-01T08:00:00Z"),T2=Instant.parse("2026-06-01T08:00:00Z"),NOW=Instant.parse("2026-12-23T08:00:00Z");
 private static UUID id(){return UUID.randomUUID();}
 private static Snapshot build(List<HrStaff> s,List<Transfer> t,List<Assignment> a,Map<UUID,String> codes){return Departments.build(s,t,List.of(),codes,a,NOW);}

 @Test void aTransferSplitsThePeriodsAndTheTimeBeforeTheFirstOneStaysUnknown(){
  UUID staff=id(),ref=id();
  var s=build(List.of(new HrStaff(staff,ref,"WARD",true)),List.of(new Transfer(staff,"WARD",T2),new Transfer(staff,"LAB",T1)),List.of(),Map.of());
  assertEquals(List.of(new Period(ref,"LAB",T1,T2),new Period(ref,"WARD",T2,null)),s.staff());
 }
 @Test void withoutATransferTheDepartmentHoldsFromTheStart(){
  UUID ref=id();
  assertEquals(List.of(new Period(ref,"LAB",null,null)),build(List.of(new HrStaff(id(),ref,"LAB",true)),List.of(),List.of(),Map.of()).staff());
 }
 @Test void humanResourcesWinsOverAnAssignmentButTheHeadIsKept(){
  UUID ref=id(),lab=id();
  var s=build(List.of(new HrStaff(id(),ref,"WARD",true)),List.of(),List.of(new Assignment(ref,"dept-"+lab,true,true,T1,null)),Map.of(lab,"LAB"));
  assertEquals(List.of(new Period(ref,"WARD",null,null)),s.staff());
  assertEquals(List.of(new Head(ref,"LAB")),s.heads());
 }
 @Test void assignmentsNeverOverlapAndAnEndedOneMakesNoHead(){
  UUID ref=id();
  var s=build(List.of(),List.of(),List.of(new Assignment(ref,"laboratory",true,false,T1,T2),new Assignment(ref,"pharmacy",false,true,T1.plusSeconds(60),null)),Map.of());
  assertEquals(List.of(new Period(ref,"LABORATORY",T1,T2),new Period(ref,"PHARMACY",T2,null)),s.staff());
  assertEquals(List.of(),s.heads());
 }
 @Test void anUnknownDepartmentIdIsLeftOut(){
  assertEquals(List.of(),build(List.of(),List.of(),List.of(new Assignment(id(),"dept-"+id(),true,true,T1,null)),Map.of()).heads());
 }
 @Test void theDeliveryRateIsASettingWithLimits(){
  assertEquals(25,RelayMain.deliveriesPerSecond(null));assertEquals(50,RelayMain.deliveriesPerSecond("50"));
  assertThrows(IllegalStateException.class,()->RelayMain.deliveriesPerSecond("0"));
  assertThrows(IllegalStateException.class,()->RelayMain.deliveriesPerSecond("many"));
 }
}
