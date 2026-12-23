package org.medicuria.imaging;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** M12: overdue critical findings are escalated on a schedule, and a report or an escalation reaches the right people. No database. */
final class ImagingEscalationWorkerTest {
 private final UUID tenant=UUID.randomUUID(),actor=UUID.randomUUID(),f1=UUID.randomUUID(),f2=UUID.randomUUID();

 @Test void eachRoundSweepsEveryFacilityAndOneFailureDoesNotStopTheOthers(){
  List<TrustedAccessContext> seen=new ArrayList<>();
  var w=ImagingEscalationWorker.configured(Map.of(ImagingEscalationWorker.ACTOR,actor.toString(),ImagingEscalationWorker.FACILITIES,f1+","+f2)::get,tenant,ImagingPgSupport.OPEN,
   a->{seen.add(a);if(a.facilityId().equals(f1))throw new ImagingRefusal("conflict");},new ArrayList<>());
  assertEquals(1,w.runOnce());assertEquals(List.of(f1,f2),seen.stream().map(TrustedAccessContext::facilityId).toList());
  assertEquals(Set.of(ImagingEscalationWorker.CAPABILITY),seen.get(0).capabilities());
 }
 @Test void theLaboratoryIdentityIsUsedWhenImagingHasNoneAndNothingRunsWithoutOne(){
  List<String> warnings=new ArrayList<>();
  assertNotNull(ImagingEscalationWorker.configured(Map.of(ImagingEscalationWorker.LAB_ACTOR,actor.toString(),ImagingEscalationWorker.LAB_FACILITIES,f1.toString())::get,tenant,ImagingPgSupport.OPEN,a->{},warnings));
  assertTrue(warnings.isEmpty());
  assertNull(ImagingEscalationWorker.configured(Map.<String,String>of()::get,tenant,ImagingPgSupport.OPEN,a->{},warnings));assertEquals(1,warnings.size());
 }
 @Test void anEscalationWithoutARoleGoesToTheDoctorsOnDutyAndAReportToTheDoctorWhoAsked(){
  UUID event=UUID.randomUUID();Map<String,Object> none=new HashMap<>();none.put("escalateToRoleCode",null);none.put("recipientId",actor.toString());
  assertEquals("alert:doctor-on-duty",ImagingAlertRelay.message(event,ImagingAlertRelay.ESCALATED,none).get("recipientRef"));
  assertEquals("role:HEAD",ImagingAlertRelay.message(event,ImagingAlertRelay.ESCALATED,Map.of("escalateToRoleCode","HEAD")).get("recipientRef"));
  var ready=ImagingAlertRelay.message(event,ImagingAlertRelay.VERIFIED,Map.of("requestingClinicianId",actor.toString(),"requestId",event.toString()));
  assertEquals(actor.toString(),ready.get("recipientRef"));assertEquals("MEDIUM",ready.get("severity"),"M37 knows LOW, MEDIUM, HIGH and CRITICAL only");
  assertEquals("/workforce/laboratory/critical-result-acknowledgement?result="+event,ready.get("link"));
  UUID nurse=UUID.randomUUID();var ward=ImagingAlertRelay.wardMessage(ready,event,nurse,true);
  assertEquals(nurse.toString(),ward.get("recipientRef"));assertEquals("/workforce/radiology/imaging-requests",ward.get("link"));assertNotEquals(ready.get("commandId"),ward.get("commandId"));
  assertEquals(ward,ImagingAlertRelay.wardMessage(ready,event,nurse,true),"a retry sends the same command");
 }
}
