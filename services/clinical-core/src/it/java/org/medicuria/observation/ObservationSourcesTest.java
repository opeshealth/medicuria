package org.medicuria.observation;

import java.nio.file.*;
import java.time.*;
import java.util.*;
import org.medicuria.events.ClinicalOutboxDispatcher.Event;
import org.junit.jupiter.api.*;
import org.medicuria.observation.ObservationPorts.*;
import org.medicuria.safety.ContentJson;
import org.medicuria.safety.FacilitySafetySettings;
import static org.junit.jupiter.api.Assertions.*;

/** Settings of the two M06 sources and the alert relay, and the M37 request that the operations-core contract test replays. Everything is synthetic. */
final class ObservationSourcesTest {
 private static final UUID CELL=UUID.randomUUID(),TENANT=UUID.randomUUID(),FACILITY=UUID.randomUUID();
 private static final List<String> PREFIXES=List.of(M30ObservationTerminology.PREFIX,M36DeviceRegistry.PREFIX);
 private static Map<String,String> settings(String prefix){
  var e=new HashMap<>(Map.of(prefix+"ORIGIN","https://peer.synthetic.test",prefix+"ISSUER","https://issuer.synthetic.test",prefix+"AUDIENCE","synth-aud",
    prefix+"SERVICE_ACTOR_ID",UUID.randomUUID().toString(),prefix+"TOKEN_DIR",Path.of("").toAbsolutePath().toString()));
  if(prefix.equals(M30ObservationTerminology.PREFIX))e.put(prefix+"PACKAGE_KEY","SYNTH-OBS-RULES");
  return e;
 }
 private static ObservationSources read(Map<String,String> env,List<String> warnings){return ObservationSources.configured(env,CELL,TENANT,Clock.systemUTC(),warnings);}
 @Test void absentSettingsKeepTheEarlierBehaviourAndSaySo(){
  var warnings=new ArrayList<String>();var s=read(Map.of(),warnings);
  assertNull(s.terminology());assertNull(s.devices());assertEquals(2,warnings.size());
 }
 @Test void completeSettingsBuildTheAdapters(){
  var env=new HashMap<String,String>();
  for(String p:PREFIXES)env.putAll(settings(p));
  var warnings=new ArrayList<String>();var s=read(env,warnings);
  assertInstanceOf(M30ObservationTerminology.class,s.terminology());assertInstanceOf(M36DeviceRegistry.class,s.devices());assertTrue(warnings.isEmpty());
 }
 @Test void anyPartialOrInvalidSettingClosesOnlyItsOwnSource(){
  for(String p:PREFIXES){
   var variants=new ArrayList<Map<String,String>>();
   for(String k:settings(p).keySet()){var part=settings(p);part.remove(k);variants.add(part);}
   for(String[] bad:new String[][]{{"ORIGIN","http://peer.synthetic.test"},{"SERVICE_ACTOR_ID","nobody"},{"TOKEN_DIR","relative"}}){var v=settings(p);v.put(p+bad[0],bad[1]);variants.add(v);}
   for(var env:variants){
    var warnings=new ArrayList<String>();var s=read(env,warnings);
    assertEquals(2,warnings.size());assertEquals(1,warnings.stream().filter(w->w.contains("settings are invalid")).count());
    if(p.equals(M30ObservationTerminology.PREFIX)){var t=s.terminology();assertThrows(SourceUnavailableException.class,()->t.forDecision(TENANT,FACILITY).code("C"));}else assertNull(s.terminology());
    if(p.equals(M36DeviceRegistry.PREFIX)){var d=s.devices();assertThrows(SourceUnavailableException.class,()->d.evidence(new DeviceClaim(TENANT,FACILITY,UUID.randomUUID(),"m36:"+UUID.randomUUID(),"C","U",Instant.now())));}else assertNull(s.devices());
   }
  }
 }
 private static UUID fixed(int n){return UUID.fromString("00000000-0000-4000-8000-00000000000"+n);}
 private static Event event(String type,UUID id,UUID recipient){
  return new Event(fixed(1),fixed(2),id,"observation_alert",fixed(8),1,type,1,UUID.randomUUID(),"{\"alertId\":\""+fixed(8)+"\",\"patientId\":\""+fixed(3)+"\",\"encounterId\":\""+fixed(4)+"\",\"observationId\":\""+fixed(5)+"\",\"recipientId\":"+(recipient==null?"null":"\""+recipient+"\"")+"}",1);
 }
 @Test void theM37RequestEqualsTheSharedContractAndItsCommandIsTheOutboxEvent()throws Exception{
  UUID id=UUID.randomUUID();
  var request=new HashMap<>(CriticalAlertRelay.request(event("observation.alert.raised",id,fixed(6)),FacilitySafetySettings.DEFAULTS).orElseThrow());
  assertEquals(id.toString(),request.remove("commandId"),"a retry of the same event finds the same message");
  assertEquals(ContentJson.parse(Files.readAllBytes(Path.of("../../contracts/m06-critical-alert-m37.json"))),request);
  for(var e:List.of(event("observation.alert.raised",id,null),event("observation.alert.escalated",id,null)))
   assertEquals("role:M06_ON_DUTY_TEAM",ContentJson.object(CriticalAlertRelay.request(e,FacilitySafetySettings.DEFAULTS).orElseThrow().get("fields")).get("recipientRef"));
  for(String t:List.of("observation.alert.acknowledged","observation.alert.action_recorded"))assertTrue(CriticalAlertRelay.request(event(t,id,null),FacilitySafetySettings.DEFAULTS).isEmpty());
  assertThrows(IllegalStateException.class,()->CriticalAlertRelay.request(event("observation.alert.other",id,null),FacilitySafetySettings.DEFAULTS));
 }
 @Test void takenByM37IsNotReached(){
  UUID command=UUID.randomUUID();var sender=new org.medicuria.security.TrustedAccessContext(TENANT,FACILITY,UUID.randomUUID(),Set.of(),Set.of());
  var answer=new HashMap<String,Object>(Map.of("itemId",fixed(7).toString(),"state","QUEUED","reached",false));
  org.medicuria.safety.ServiceReader m37=(a,path)->path.equals("/api/v1/operations/connectors/M37/reached/"+command)?Optional.of(answer):Optional.empty();
  assertFalse(org.medicuria.safety.M37Reach.of(m37,sender,command).reached());
  answer.put("state","DELIVERED");answer.put("reached",true);
  assertEquals(new org.medicuria.safety.M37Reach(fixed(7),true),org.medicuria.safety.M37Reach.of(m37,sender,command));
  assertFalse(org.medicuria.safety.M37Reach.of(m37,sender,UUID.randomUUID()).reached(),"a message M37 does not know reached nobody");
 }
 @Test void theRelayStartsOnlyWithCompleteSettings(){
  var warnings=new ArrayList<String>();
  assertNull(CriticalAlertRelay.configured(Map.of(),()->null,a->null,CELL,TENANT,Clock.systemUTC(),warnings));
  var part=settings(CriticalAlertRelay.PREFIX);part.remove(CriticalAlertRelay.PREFIX+"ISSUER");
  assertNull(CriticalAlertRelay.configured(part,()->null,a->null,CELL,TENANT,Clock.systemUTC(),warnings));
  assertEquals(2,warnings.size());assertTrue(warnings.stream().allMatch(w->w.contains("local alert worklist")));
  assertNotNull(CriticalAlertRelay.configured(settings(CriticalAlertRelay.PREFIX),()->null,a->null,CELL,TENANT,Clock.systemUTC(),warnings));assertEquals(2,warnings.size());
 }
}
