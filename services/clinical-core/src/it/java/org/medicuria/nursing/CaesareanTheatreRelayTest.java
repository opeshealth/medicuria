package org.medicuria.nursing;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Clock;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/** A withdrawn caesarean call reaches theatre once, named by the call only, and waits when theatre does not answer. */
class CaesareanTheatreRelayTest {
 private static final UUID T=UUID.randomUUID(),F=UUID.randomUUID(),CALL=UUID.randomUUID(),E=UUID.randomUUID();
 private static ClinicalOutboxDispatcher.Event event(String type){
  return new ClinicalOutboxDispatcher.Event(T,F,E,CaesareanTheatreRelay.AGGREGATE,CALL,2,type,1,UUID.randomUUID(),"{}",1);
 }
 private static CaesareanTheatreRelay relay(List<Map<String,Object>> seen,ServiceReader.Reply reply){
  var theatre=new ServiceReader(){
   @Override public Optional<Object> get(TrustedAccessContext a,String path){throw new AssertionError("no read");}
   @Override public Reply post(TrustedAccessContext a,String path,Map<String,Object> body){throw new AssertionError("a command, not a post");}
   @Override public Reply command(TrustedAccessContext a,String path,UUID key,Map<String,Object> body){
    assertEquals(CaesareanTheatreRelay.WITHDRAW_PATH,path);assertEquals(E,key);assertEquals(F,a.facilityId());
    if(reply==null)throw new SafetyRefused("unavailable");
    seen.add(body);return reply;
   }
  };
  var maternity=new MaternityJdbc(a->{throw new AssertionError("a withdrawal reads nothing");},"OWNER-TEST-REF",(org.medicuria.registration.api.NewbornRegistration)java.lang.reflect.Proxy.newProxyInstance(
   CaesareanTheatreRelayTest.class.getClassLoader(),new Class<?>[]{org.medicuria.registration.api.NewbornRegistration.class},(p,m,x)->{throw new AssertionError("no baby");}));
  return new CaesareanTheatreRelay(theatre,maternity,Clock.systemUTC());
 }

 @Test void theatreIsToldOfAWithdrawal()throws Exception{
  var seen=new ArrayList<Map<String,Object>>();
  relay(seen,new ServiceReader.Reply(200,Map.of("known",true))).publish(event(CaesareanTheatreRelay.WITHDRAWN));
  assertEquals(List.of(Map.of("commandId",E.toString(),"source","MATERNITY","sourceRef",CALL.toString())),seen);
 }
 @Test void aWithdrawalWaitsWhileTheatreIsAway(){
  assertThrows(ClinicalOutboxDispatcher.Unavailable.class,()->relay(new ArrayList<>(),null).publish(event(CaesareanTheatreRelay.WITHDRAWN)));
 }
 @Test void anUnknownEventIsRefused(){
  assertThrows(IllegalStateException.class,()->relay(new ArrayList<>(),null).publish(event("nursing_maternity.other")));
 }
}
