package org.medicuria.observation;

import java.nio.file.*;
import java.time.*;
import java.util.*;
import java.util.function.BiFunction;
import org.junit.jupiter.api.*;
import org.medicuria.observation.ObservationPorts.*;
import org.medicuria.safety.ContentJson;
import static org.junit.jupiter.api.Assertions.*;

/** Settings of the three M06 sources, and the M37 request that the operations-core contract test replays. Everything is synthetic. */
final class ObservationSourcesTest {
 private static final UUID CELL=UUID.randomUUID(),TENANT=UUID.randomUUID(),FACILITY=UUID.randomUUID();
 private static final List<String> PREFIXES=List.of(M30ObservationTerminology.PREFIX,M36DeviceRegistry.PREFIX,M37CriticalEscalation.PREFIX);
 private static Map<String,String> settings(String prefix){
  var e=new HashMap<>(Map.of(prefix+"ORIGIN","https://peer.synthetic.test",prefix+"ISSUER","https://issuer.synthetic.test",prefix+"AUDIENCE","synth-aud",
    prefix+"SERVICE_ACTOR_ID",UUID.randomUUID().toString(),prefix+"TOKEN_DIR",Path.of("").toAbsolutePath().toString()));
  if(prefix.equals(M30ObservationTerminology.PREFIX))e.put(prefix+"PACKAGE_KEY","SYNTH-OBS-RULES");
  return e;
 }
 private static ObservationSources read(Map<String,String> env,List<String> warnings){return ObservationSources.configured(env,CELL,TENANT,Clock.systemUTC(),warnings);}
 @Test void absentSettingsKeepTheEarlierBehaviourAndSaySo(){
  var warnings=new ArrayList<String>();var s=read(Map.of(),warnings);
  assertNull(s.terminology());assertNull(s.devices());assertInstanceOf(UnavailableEscalation.class,s.escalation());assertEquals(3,warnings.size());
 }
 @Test void completeSettingsBuildTheAdapters(){
  var env=new HashMap<String,String>();
  for(String p:PREFIXES)env.putAll(settings(p));
  var warnings=new ArrayList<String>();var s=read(env,warnings);
  assertInstanceOf(M30ObservationTerminology.class,s.terminology());assertInstanceOf(M36DeviceRegistry.class,s.devices());assertInstanceOf(M37CriticalEscalation.class,s.escalation());assertTrue(warnings.isEmpty());
 }
 @Test void anyPartialOrInvalidSettingClosesOnlyItsOwnSource(){
  for(String p:PREFIXES){
   var variants=new ArrayList<Map<String,String>>();
   for(String k:settings(p).keySet()){var part=settings(p);part.remove(k);variants.add(part);}
   for(String[] bad:new String[][]{{"ORIGIN","http://peer.synthetic.test"},{"SERVICE_ACTOR_ID","nobody"},{"TOKEN_DIR","relative"}}){var v=settings(p);v.put(p+bad[0],bad[1]);variants.add(v);}
   for(var env:variants){
    var warnings=new ArrayList<String>();var s=read(env,warnings);
    assertEquals(3,warnings.size());assertEquals(1,warnings.stream().filter(w->w.contains("settings are invalid")).count());
    if(p.equals(M30ObservationTerminology.PREFIX)){var t=s.terminology();assertThrows(SourceUnavailableException.class,()->t.forDecision(TENANT,FACILITY).code("C"));}else assertNull(s.terminology());
    if(p.equals(M36DeviceRegistry.PREFIX)){var d=s.devices();assertThrows(SourceUnavailableException.class,()->d.evidence(new DeviceClaim(TENANT,FACILITY,UUID.randomUUID(),"m36:"+UUID.randomUUID(),"C","U",Instant.now())));}else assertNull(s.devices());
    assertInstanceOf(UnavailableEscalation.class,s.escalation());
   }
  }
 }
 private static UUID fixed(int n){return UUID.fromString("00000000-0000-4000-8000-00000000000"+n);}
 @Test void theM37RequestEqualsTheSharedContractAndItsCommandDependsOnlyOnTheAlert()throws Exception{
  BiFunction<UUID,Integer,Map<String,Object>> request=(command,version)->M37CriticalEscalation.request(new CriticalResultNotice(fixed(1),fixed(2),fixed(3),fixed(4),command,"SYNTH","U","HIGH",fixed(9),version,Instant.now(),fixed(5),fixed(6)));
  var first=new HashMap<>(request.apply(UUID.randomUUID(),1));
  assertEquals(first,request.apply(UUID.randomUUID(),1),"a retry under a new M06 command raises the same alert");
  assertNotEquals(first.get("commandId"),request.apply(UUID.randomUUID(),2).get("commandId"));
  first.remove("commandId");
  assertEquals(ContentJson.parse(Files.readAllBytes(Path.of("../../contracts/m06-critical-alert-m37.json"))),first);
 }
}
