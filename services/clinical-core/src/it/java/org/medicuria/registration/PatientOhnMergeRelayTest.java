package org.medicuria.registration;

import static org.junit.jupiter.api.Assertions.*;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.safety.SafetyRefused;
import org.medicuria.safety.ServiceReader;
import org.medicuria.security.TrustedAccessContext;

/** M01 to the programmes service (and from there to OHN): what the merge relay hands over, its key, and outage versus refusal. Synthetic identifiers only. */
final class PatientOhnMergeRelayTest {
 private final UUID tenant=UUID.randomUUID(),fac=UUID.randomUUID(),source=UUID.randomUUID(),target=UUID.randomUUID();
 private final List<Map<String,Object>> sent=new ArrayList<>();private final List<UUID> keys=new ArrayList<>();
 private boolean down;private int status=201;
 private final ServiceReader programmes=new ServiceReader(){
  @Override public Optional<Object> get(TrustedAccessContext a,String path){throw new AssertionError("the relay never reads");}
  @Override public Reply command(TrustedAccessContext a,String path,UUID key,Map<String,Object> body){
   assertEquals("/api/v1/programmes/identity/merge-notices",path);assertEquals(fac,a.facilityId());assertEquals(tenant,a.tenantId());
   if(down)throw new SafetyRefused("unavailable");
   sent.add(body);keys.add(key);return new Reply(status,Map.of());
  }
 };
 private final PatientOhnMergeRelay relay=new PatientOhnMergeRelay(programmes,true,Clock.fixed(Instant.parse("2026-12-04T10:00:00Z"),ZoneOffset.UTC));
 private ClinicalOutboxDispatcher.Event event(String type,String payload){
  return new ClinicalOutboxDispatcher.Event(tenant,fac,UUID.randomUUID(),"patient",source,3,type,1,UUID.randomUUID(),payload,1);
 }

 @Test void aMergeAndItsReversalAreHandedOverWithTheEventIdAsKey()throws Exception{
  var merged=event("patient.merged","{\"targetPatientId\": \""+target+"\"}");
  relay.publish(merged);
  assertEquals(Map.of("kind","MERGED","sourcePatientRef",source.toString(),"targetPatientRef",target.toString(),"occurredAt","2026-12-04T10:00:00Z","synthetic",true),sent.getFirst());
  assertEquals(merged.eventId(),keys.getFirst());
  status=200;relay.publish(event("patient.unmerged","{\"targetPatientId\":\""+target+"\"}"));
  assertEquals("UNMERGED",sent.getLast().get("kind"));
 }
 @Test void anOutageIsRetriedARefusalIsNotAndAnEventWithoutThePairIsNeverGuessed(){
  down=true;
  var e=assertThrows(ClinicalOutboxDispatcher.Unavailable.class,()->relay.publish(event("patient.merged","{\"targetPatientId\":\""+target+"\"}")));
  assertEquals("PROGRAMMES_UNAVAILABLE",e.getMessage());
  down=false;status=409;
  assertThrows(IllegalStateException.class,()->relay.publish(event("patient.merged","{\"targetPatientId\":\""+target+"\"}")));
  assertThrows(IllegalStateException.class,()->relay.publish(event("patient.merged","{}")),"an older event without the other patient");
  assertThrows(IllegalStateException.class,()->relay.publish(event("patient.merge.rejected","{\"targetPatientId\":\""+target+"\"}")));
  assertEquals(1,sent.size(),"only the refused hand-over reached the service; the outage and the unreadable events sent nothing");
 }
 @Test void withoutSettingsNothingIsClaimed(){
  var warnings=new ArrayList<String>();
  assertNull(PatientOhnMergeRelay.configured(Map.of(),()->{throw new AssertionError();},UUID.randomUUID(),tenant,Clock.systemUTC(),warnings));
  assertTrue(warnings.getFirst().startsWith(PatientOhnMergeRelay.PREFIX));
 }
}
