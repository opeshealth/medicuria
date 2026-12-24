package org.medicuria.observation;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/** A proposed limit becomes one internal message to its reviewer, without the measurement or the value, and only while it still waits. */
class PolicyProposalRelayTest {
 private static final UUID T=UUID.randomUUID(),F=UUID.randomUUID(),POLICY=UUID.randomUUID(),E=UUID.randomUUID();
 private static ClinicalOutboxDispatcher.Event event(String type){return new ClinicalOutboxDispatcher.Event(T,F,E,PolicyProposalRelay.AGGREGATE,POLICY,1,type,1,UUID.randomUUID(),"{}",1);}
 private static ServiceReader m37(List<Map<String,Object>> seen,ServiceReader.Reply reply){
  return new ServiceReader(){
   @Override public Optional<Object> get(TrustedAccessContext a,String path){throw new AssertionError("no read");}
   @Override public Reply post(TrustedAccessContext a,String path,Map<String,Object> body){
    assertEquals(PolicyProposalRelay.PATH,path);assertEquals(F,a.facilityId());
    if(reply==null)throw new SafetyRefused("unavailable");
    seen.add(body);return reply;
   }
  };
 }
 private static final ServiceReader.Reply TAKEN=new ServiceReader.Reply(201,Map.of("module","M37","recordType","MESSAGE","facility",F.toString())),
  HELD=new ServiceReader.Reply(409,Map.of("error","idempotency_collision"));

 @Test void theReviewerIsToldOnceWithALinkToThePage()throws Exception{
  var seen=new ArrayList<Map<String,Object>>();
  new PolicyProposalRelay(m37(seen,TAKEN),(a,id)->id.equals(POLICY)).publish(event(PolicyProposalRelay.EVENT));
  new PolicyProposalRelay(m37(seen,HELD),(a,id)->true).publish(event(PolicyProposalRelay.EVENT));
  assertEquals(seen.get(0),seen.get(1),"a retry is the same message");
  var sent=seen.getFirst();
  assertEquals("role:CRITICAL_LIMIT_REVIEWER",sent.get("recipientRef"));assertEquals(E.toString(),sent.get("commandId"));
  assertEquals("/workforce/observations/observation-verification",sent.get("link"));
  assertFalse(sent.toString().contains(POLICY.toString()));
 }
 @Test void aProposalAlreadyDecidedNeedsNoMessage()throws Exception{
  var seen=new ArrayList<Map<String,Object>>();
  new PolicyProposalRelay(m37(seen,TAKEN),(a,id)->false).publish(event(PolicyProposalRelay.EVENT));
  assertTrue(seen.isEmpty());
 }
 @Test void anOutageOrAnotherEventStaysPending(){
  var seen=new ArrayList<Map<String,Object>>();
  assertThrows(ClinicalOutboxDispatcher.Unavailable.class,()->new PolicyProposalRelay(m37(seen,null),(a,id)->true).publish(event(PolicyProposalRelay.EVENT)));
  assertThrows(ClinicalOutboxDispatcher.Unavailable.class,()->new PolicyProposalRelay(m37(seen,TAKEN),(a,id)->true).publish(event("observation_policy.activated")));
  assertTrue(seen.isEmpty());
 }
}
