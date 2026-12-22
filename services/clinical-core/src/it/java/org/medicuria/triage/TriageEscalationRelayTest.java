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
  assertFalse(sent.toString().contains(P.toString())||sent.toString().contains(CASE.toString()),"no patient and no case in the message");
 }
 @Test void aRetryAfterALostAnswerIsTheSameMessageAndEndsDelivered()throws Exception{
  var seen=new ArrayList<Map<String,Object>>();
  new TriageEscalationRelay(m37(seen,accepted())).publish(event(TriageEscalationRelay.EVENT));
  new TriageEscalationRelay(m37(seen,new ServiceReader.Reply(409,Map.of("error","idempotency_result_superseded")))).publish(event(TriageEscalationRelay.EVENT));
  assertEquals(seen.get(0),seen.get(1));
 }
 @Test void anOutageARefusalAndAnUnknownEventStayPending(){
  var seen=new ArrayList<Map<String,Object>>();
  for(var peer:List.of(m37(seen,null),m37(seen,new ServiceReader.Reply(403,Map.of("error","forbidden")))))
   assertThrows(ClinicalOutboxDispatcher.Unavailable.class,()->new TriageEscalationRelay(peer).publish(event(TriageEscalationRelay.EVENT)));
  assertThrows(ClinicalOutboxDispatcher.Unavailable.class,()->new TriageEscalationRelay(m37(seen,accepted())).publish(event("triage.other")));
 }
}
