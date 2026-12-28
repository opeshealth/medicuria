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
 @Test void aWithdrawnFindingIsToldInBothLanguages(){
  UUID event=UUID.randomUUID(),request=UUID.randomUUID();
  var told=ImagingAlertRelay.message(event,ImagingAlertRelay.WITHDRAWN,Map.of("requestingClinicianId",actor.toString(),"requestId",request.toString(),"reasonCode","SYN_CLARIFY"));
  assertEquals(actor.toString(),told.get("recipientRef"));assertEquals(event.toString(),told.get("commandId"),"a retry sends the same command");
  String words=told.get("title")+" "+told.get("body");
  assertTrue(words.contains("sent back for correction")&&words.contains("Attendez")&&words.contains("renvoyé pour correction"),words);
  assertFalse(words.contains("SYN_CLARIFY"),"the reason is read on the request, where the permissions apply");
  assertTrue(String.valueOf(told.get("title")).length()<=200,"M37 refuses a longer title");
 }
 @Test void aScanWithoutAReportIsToldToTheDoctorWhoAsked(){
  UUID event=UUID.randomUUID();
  var told=ImagingAlertRelay.message(event,ImagingAlertRelay.UNREPORTED,Map.of("requestingClinicianId",actor.toString(),"requestId",UUID.randomUUID().toString()));
  assertEquals(actor.toString(),told.get("recipientRef"));assertEquals(event.toString(),told.get("commandId"),"a retry sends the same command");
  assertTrue(String.valueOf(told.get("title")).startsWith("Images ready, not reported"));assertEquals("MEDIUM",told.get("severity"));
 }
 @Test void aMachineFaultIsToldToMaintenance(){
  UUID event=UUID.randomUUID();
  var stopped=ImagingAlertRelay.message(event,ImagingAlertRelay.MACHINE_FAULT,Map.of("machineId",UUID.randomUUID().toString(),"machineCode","CT1","stateCode","OUT_OF_SERVICE"));
  assertEquals("role:MAINTENANCE_TEAM",stopped.get("recipientRef"));assertEquals("HIGH",stopped.get("severity"));assertEquals(event.toString(),stopped.get("commandId"),"a retry sends the same command");
  assertTrue(String.valueOf(stopped.get("title")).endsWith("CT1"));
  assertEquals("MEDIUM",ImagingAlertRelay.message(event,ImagingAlertRelay.MACHINE_FAULT,Map.of("machineCode","CT1","stateCode","RESTRICTED")).get("severity"));
 }
 @Test void aReturnedOrRefusedExaminationIsToldToTheDoctorWhoAskedAndAnApprovalIsNot(){
  UUID event=UUID.randomUUID();
  assertTrue(ImagingAlertRelay.refusal(ImagingAlertRelay.RETURNED,Map.of("reasonCode","UNCLEAR_INDICATION")));
  assertTrue(ImagingAlertRelay.refusal(ImagingAlertRelay.REVIEWED,Map.of("decision","DECLINED")));
  assertTrue(ImagingAlertRelay.refusal(ImagingAlertRelay.ARRIVAL_REVIEWED,Map.of("decision","DECLINED")));
  assertFalse(ImagingAlertRelay.refusal(ImagingAlertRelay.REVIEWED,Map.of("decision","APPROVED")));
  assertFalse(ImagingAlertRelay.refusal(ImagingAlertRelay.ARRIVAL_REVIEWED,Map.of("decision","CLEARED")));
  assertEquals("/workforce/radiology/request-queue",ImagingAlertRelay.message(event,ImagingAlertRelay.RETURNED,Map.of("requestingClinicianId",actor.toString())).get("link"),"the page where the doctor answers and sends again");
  for(String type:List.of(ImagingAlertRelay.RETURNED,ImagingAlertRelay.REVIEWED,ImagingAlertRelay.ARRIVAL_REVIEWED)){
   var told=ImagingAlertRelay.message(event,type,Map.of("requestingClinicianId",actor.toString(),"reasonCode","UNCLEAR_INDICATION"));
   assertEquals(actor.toString(),told.get("recipientRef"));assertEquals(event.toString(),told.get("commandId"),"a retry sends the same command");
   assertFalse((told.get("title")+" "+told.get("body")).contains("UNCLEAR"),"the reason is read on the request, where the permissions apply");
  }
 }
}
