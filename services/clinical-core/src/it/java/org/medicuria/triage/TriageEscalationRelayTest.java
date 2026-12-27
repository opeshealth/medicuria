package org.medicuria.triage;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.Test;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/** One escalation at triage becomes one CRITICAL message to the doctor on duty, keyed by its event, with no word about the patient. */
class TriageEscalationRelayTest {
 private static final UUID T=UUID.randomUUID(),F=UUID.randomUUID(),CASE=UUID.randomUUID(),P=UUID.randomUUID(),E=UUID.randomUUID();
 private static ClinicalOutboxDispatcher.Event event(String type){
  return new ClinicalOutboxDispatcher.Event(T,F,E,TriageEscalationRelay.AGGREGATE,CASE,1,type,1,UUID.randomUUID(),"{\"caseId\":\""+CASE+"\",\"patientId\":\""+P+"\",\"severity\":\"CRITICAL\"}",1);
 }
 private static ServiceReader m37(List<Map<String,Object>> seen,ServiceReader.Reply reply){
  return new ServiceReader(){
   @Override public Optional<Object> get(TrustedAccessContext a,String path){throw new AssertionError("no read");}
   @Override public Reply post(TrustedAccessContext a,String path,Map<String,Object> body){
    assertEquals(TriageEscalationRelay.PATH,path);assertEquals(F,a.facilityId());
    if(reply==null)throw new SafetyRefused("unavailable");
    seen.add(body);return reply;
   }
  };
 }
 private static ServiceReader.Reply accepted(){return new ServiceReader.Reply(201,Map.of("module","M37","recordType","MESSAGE","facility",F.toString()));}

 @Test void oneCriticalMessageToTheDoctorOnDutyWithoutPatientData()throws Exception{
  var seen=new ArrayList<Map<String,Object>>();
  new TriageEscalationRelay(m37(seen,accepted())).publish(event(TriageEscalationRelay.EVENT));
  var sent=seen.getFirst();
  assertEquals("CRITICAL",sent.get("severity"));assertEquals("alert:doctor-on-duty",sent.get("recipientRef"));assertEquals(E.toString(),sent.get("commandId"));
  assertFalse(sent.toString().contains(P.toString()),"no patient in the message");
  // The case is named by its number, and the message opens it.
  assertTrue(String.valueOf(sent.get("body")).contains(TriageEscalationRelay.shortCase(CASE)));assertTrue(String.valueOf(sent.get("link")).endsWith("?case="+CASE));
 }
 @Test void aRetryAfterALostAnswerIsTheSameMessageAndEndsDelivered()throws Exception{
  var seen=new ArrayList<Map<String,Object>>();
  new TriageEscalationRelay(m37(seen,accepted())).publish(event(TriageEscalationRelay.EVENT));
  new TriageEscalationRelay(m37(seen,new ServiceReader.Reply(409,Map.of("error","idempotency_result_superseded")))).publish(event(TriageEscalationRelay.EVENT));
  assertEquals(seen.get(0),seen.get(1));
 }
 @Test void aSignedCriticalReadingAndAnEmergencyArrivalHaveTheirOwnMessages()throws Exception{
  var seen=new ArrayList<Map<String,Object>>();
  new TriageEscalationRelay(m37(seen,accepted())).publish(event(TriageEscalationRelay.CRITICAL_SIGNED));
  new TriageEscalationRelay(m37(seen,accepted())).publish(event(TriageEscalationRelay.ARRIVED));
  assertEquals(2,seen.size());assertNotEquals(seen.get(0).get("title"),seen.get(1).get("title"));
  for(var m:seen){assertEquals("alert:doctor-on-duty",m.get("recipientRef"));assertEquals("CRITICAL",m.get("severity"));assertFalse(m.toString().contains(P.toString()));assertTrue(m.toString().contains(TriageEscalationRelay.shortCase(CASE)));
   // Both languages of the title name the case, within the 200 characters M37 takes.
   String title=String.valueOf(m.get("title"));assertTrue(title.length()<=200);
   for(String half:title.split(" / "))assertTrue(half.endsWith("("+TriageEscalationRelay.shortCase(CASE)+")"),half);}
 }
 @Test void aDueReassessmentTellsTheTriageNursesWithoutPatientData()throws Exception{
  var seen=new ArrayList<Map<String,Object>>();
  new TriageEscalationRelay(m37(seen,accepted())).publish(event(TriageEscalationRelay.REASSESS_DUE));
  var sent=seen.getFirst();
  assertEquals("alert:emergency",sent.get("recipientRef"));assertEquals("HIGH",sent.get("severity"));
  assertFalse(sent.toString().contains(P.toString())||sent.toString().contains(CASE.toString()));
 }
 /** A takeover tells the doctor who had started the consultation, by their own address, once, without the patient, the ticket or the reason. */
 @Test void aTakeoverTellsTheFirstDoctorOnly()throws Exception{
  var seen=new ArrayList<Map<String,Object>>();UUID first=UUID.randomUUID(),entry=UUID.randomUUID();
  var event=new ClinicalOutboxDispatcher.Event(T,F,E,TriageEscalationRelay.TAKEOVER,entry,3,TriageEscalationRelay.TAKEN_OVER,1,UUID.randomUUID(),"{\"entryId\":\""+entry+"\",\"firstDoctorId\":\""+first+"\"}",1);
  new TriageEscalationRelay(m37(seen,accepted())).publish(event);new TriageEscalationRelay(m37(seen,accepted())).publish(event);
  assertEquals(first.toString(),seen.getFirst().get("recipientRef"));assertEquals("MEDIUM",seen.getFirst().get("severity"));
  assertEquals(seen.get(0),seen.get(1),"a retry is the same message");assertFalse(seen.getFirst().toString().contains(entry.toString()));
 }
 @Test void aReassessmentThatCannotBeCheckedStaysPending(){
  var seen=new ArrayList<Map<String,Object>>();
  TriageEscalationRelay.ScopedConnections down=a->{throw new java.sql.SQLException("down");};
  assertThrows(ClinicalOutboxDispatcher.Unavailable.class,()->new TriageEscalationRelay(m37(seen,accepted()),down).publish(event(TriageEscalationRelay.REASSESS_DUE)));
  assertTrue(seen.isEmpty());
 }
 @Test void onlyTheLimitOfTheAgeIsApplied(){
  var every=new org.medicuria.observation.api.CriticalLimits.Limit(UUID.randomUUID(),"HEART_RATE","/min",new java.math.BigDecimal("1"),new java.math.BigDecimal("2"),null,null);
  var baby=new org.medicuria.observation.api.CriticalLimits.Limit(UUID.randomUUID(),"HEART_RATE","/min",null,new java.math.BigDecimal("9"),0,12);
  assertEquals(List.of(baby),org.medicuria.observation.api.CriticalLimits.forAge(List.of(every,baby),3));
  assertEquals(List.of(every),org.medicuria.observation.api.CriticalLimits.forAge(List.of(every,baby),40));
  assertEquals(List.of(every),org.medicuria.observation.api.CriticalLimits.forAge(List.of(every,baby),null));
  assertEquals(List.of(baby),org.medicuria.observation.api.CriticalLimits.forAge(List.of(baby),null));
  assertTrue(baby.breachedBy(new java.math.BigDecimal("10")));assertFalse(baby.breachedBy(new java.math.BigDecimal("9")));
 }
 @Test void anOutageARefusalAndAnUnknownEventStayPending(){
  var seen=new ArrayList<Map<String,Object>>();
  for(var peer:List.of(m37(seen,null),m37(seen,new ServiceReader.Reply(403,Map.of("error","forbidden")))))
   assertThrows(ClinicalOutboxDispatcher.Unavailable.class,()->new TriageEscalationRelay(peer).publish(event(TriageEscalationRelay.EVENT)));
  assertThrows(ClinicalOutboxDispatcher.Unavailable.class,()->new TriageEscalationRelay(m37(seen,accepted())).publish(event("triage.other")));
 }
}
