package org.medicuria.triage;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.Test;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/** The emergency intake's event becomes one consent follow-up request, keyed by the event, and an outage keeps it pending. */
class EmergencyConsentRelayTest {
 private static final UUID T=UUID.randomUUID(),F=UUID.randomUUID(),CASE=UUID.randomUUID(),P=UUID.randomUUID(),E=UUID.randomUUID();
 private static ClinicalOutboxDispatcher.Event event(String type){
  return new ClinicalOutboxDispatcher.Event(T,F,E,EmergencyConsentRelay.AGGREGATE,CASE,1,type,1,UUID.randomUUID(),"{\"caseId\":\""+CASE+"\",\"patientId\":\""+P+"\"}",1);
 }
 private static ServiceReader peer(AtomicReference<String> seen,ServiceReader.Reply reply){
  return new ServiceReader(){
   @Override public Optional<Object> get(TrustedAccessContext a,String path){throw new AssertionError("no read");}
   @Override public Reply command(TrustedAccessContext a,String path,UUID key,Map<String,Object> body){
    if(reply==null)throw new SafetyRefused("unavailable");
    seen.set(a.facilityId()+" "+path+" "+key+" "+new TreeMap<>(body));return reply;
   }
  };
 }
 @Test void oneFollowUpKeyedByTheEvent()throws Exception{
  var seen=new AtomicReference<String>();
  new EmergencyConsentRelay(peer(seen,new ServiceReader.Reply(201,Map.of("subjectRef",P.toString(),"status","OPEN")))).publish(event(EmergencyConsentRelay.EVENT));
  assertEquals(F+" /api/v1/privacy/consent-followups "+E+" {reason=EMERGENCY, source=EMERGENCY, subjectRef="+P+"}",seen.get());
  // A patient whose consent is already in force: the privacy service opens nothing and the event is done.
  new EmergencyConsentRelay(peer(seen,new ServiceReader.Reply(200,Map.of("subjectRef",P.toString(),"status","CONSENT_RECORDED")))).publish(event(EmergencyConsentRelay.EVENT));
 }
 @Test void anOutageIsRetriedAndARefusalIsNotDelivered(){
  var seen=new AtomicReference<String>();
  assertThrows(ClinicalOutboxDispatcher.Unavailable.class,()->new EmergencyConsentRelay(peer(seen,null)).publish(event(EmergencyConsentRelay.EVENT)));
  assertThrows(IllegalStateException.class,()->new EmergencyConsentRelay(peer(seen,new ServiceReader.Reply(409,Map.of("error","idempotency_collision")))).publish(event(EmergencyConsentRelay.EVENT)));
  assertThrows(IllegalStateException.class,()->new EmergencyConsentRelay(peer(seen,new ServiceReader.Reply(201,Map.of("subjectRef",P.toString())))).publish(event("emergency.other")));
 }
}
