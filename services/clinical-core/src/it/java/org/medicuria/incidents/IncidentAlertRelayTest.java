package org.medicuria.incidents;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/** A serious incident becomes one CRITICAL message to hospital management, keyed by its event, that says nothing about the incident itself. */
class IncidentAlertRelayTest {
 private static final UUID T=UUID.randomUUID(),F=UUID.randomUUID(),INCIDENT=UUID.randomUUID(),E=UUID.randomUUID();
 private static ClinicalOutboxDispatcher.Event event(String type,String payload){
  return new ClinicalOutboxDispatcher.Event(T,F,E,IncidentAlertRelay.AGGREGATE,INCIDENT,1,type,1,UUID.randomUUID(),payload,1);
 }
 private static ServiceReader m37(List<Map<String,Object>> seen,ServiceReader.Reply reply){
  return new ServiceReader(){
   @Override public Optional<Object> get(TrustedAccessContext a,String path){throw new AssertionError("no read");}
   @Override public Reply post(TrustedAccessContext a,String path,Map<String,Object> body){
    assertEquals(IncidentAlertRelay.PATH,path);assertEquals(F,a.facilityId());
    if(reply==null)throw new SafetyRefused("unavailable");
    seen.add(body);return reply;
   }
  };
 }
 private static ServiceReader.Reply accepted(){return new ServiceReader.Reply(201,Map.of("module","M37","recordType","MESSAGE","facility",F.toString()));}

 @Test void aSeriousIncidentTellsManagementOnceAndSaysNothingAboutIt()throws Exception{
  var seen=new ArrayList<Map<String,Object>>();var event=event(IncidentAlertRelay.EVENT,"{\"category\":\"FALL\",\"severity\":\"DEATH\",\"alertManagement\":true}");
  new IncidentAlertRelay(m37(seen,accepted())).publish(event);
  new IncidentAlertRelay(m37(seen,new ServiceReader.Reply(409,Map.of("error","idempotency_collision")))).publish(event);
  assertEquals(seen.get(0),seen.get(1),"a retry is the same message");
  var sent=seen.getFirst();
  assertEquals("CRITICAL",sent.get("severity"));assertEquals("role:HOSPITAL_MANAGEMENT",sent.get("recipientRef"));assertEquals(E.toString(),sent.get("commandId"));
  assertEquals("/workforce/incidents/"+INCIDENT,sent.get("link"),"the notice opens the incident");
  var words=sent.get("title")+" "+sent.get("body");
  for(String word:List.of("FALL","DEATH",INCIDENT.toString()))assertFalse(words.contains(word),word);
  for(String word:List.of("FALL","DEATH"))assertFalse(sent.toString().contains(word),word);
 }
 /** The person named to follow it up is told, and nobody else; the words say nothing about the incident. */
 @Test void thePersonAssignedIsToldWithALinkToTheIncident()throws Exception{
  var seen=new ArrayList<Map<String,Object>>();UUID person=UUID.randomUUID();
  var event=event("nursing_incident.assigned","{\"revision\":2,\"assigneeId\":\""+person+"\",\"tellAssignee\":true}");
  new IncidentAlertRelay(m37(seen,accepted())).publish(event);
  new IncidentAlertRelay(m37(seen,new ServiceReader.Reply(409,Map.of("error","idempotency_collision")))).publish(event);
  assertEquals(seen.get(0),seen.get(1),"a retry is the same message");
  var sent=seen.getFirst();
  assertEquals("staff:"+person,sent.get("recipientRef"));assertEquals("HIGH",sent.get("severity"));assertEquals(E.toString(),sent.get("commandId"));
  assertEquals("/workforce/incidents/"+INCIDENT,sent.get("link"));
 }
 @Test void anAssignmentToOneselfOrFromBeforeThisRelayIsFinishedWithoutAMessage()throws Exception{
  var seen=new ArrayList<Map<String,Object>>();
  for(String payload:List.of("{\"revision\":2}","{\"revision\":2,\"assigneeId\":\""+UUID.randomUUID()+"\",\"tellAssignee\":false}"))
   new IncidentAlertRelay(m37(seen,accepted())).publish(event("nursing_incident.assigned",payload));
  assertTrue(seen.isEmpty());
 }
 @Test void anOrdinaryOrOlderReportIsFinishedWithoutAMessage()throws Exception{
  var seen=new ArrayList<Map<String,Object>>();
  for(String payload:List.of("{\"alertManagement\":false}","{\"category\":\"FALL\"}"))new IncidentAlertRelay(m37(seen,accepted())).publish(event(IncidentAlertRelay.EVENT,payload));
  assertTrue(seen.isEmpty());
 }
 @Test void anOutageOrAnotherEventStaysPending(){
  var seen=new ArrayList<Map<String,Object>>();
  assertThrows(ClinicalOutboxDispatcher.Unavailable.class,()->new IncidentAlertRelay(m37(seen,null)).publish(event(IncidentAlertRelay.EVENT,"{\"alertManagement\":true}")));
  assertThrows(ClinicalOutboxDispatcher.Unavailable.class,()->new IncidentAlertRelay(m37(seen,accepted())).publish(event("nursing_incident.closed","{}")));
  assertTrue(seen.isEmpty());
 }
}
