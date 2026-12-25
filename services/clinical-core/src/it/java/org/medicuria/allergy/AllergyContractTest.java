package org.medicuria.allergy;

import java.nio.file.*;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.safety.*;
import static org.junit.jupiter.api.Assertions.*;

/** No database: dark-by-default gate, strict JSON, shape validation, the M26 AllergyFeed compatibility of the projection. Synthetic values only. */
final class AllergyContractTest {
 private static final String AUTH="SYNTHETIC-AUTH-REF-0001";
 private static ModuleGate gate(Map<String,String> env){return new ModuleGate("M07",env::get);}

 @Test void theGateNeedsBothTheFlagAndAReferenceAndReadsThemOnEveryCall(){
  assertFalse(gate(Map.of()).enabled());
  assertFalse(gate(Map.of("MEDICURIA_M07_ENABLED","true")).enabled());
  assertFalse(gate(Map.of("MEDICURIA_M07_AUTHORIZATION_REF",AUTH)).enabled());
  for(String flag:List.of("TRUE","True","1","yes","on","false",""))assertFalse(gate(Map.of("MEDICURIA_M07_ENABLED",flag,"MEDICURIA_M07_AUTHORIZATION_REF",AUTH)).enabled(),flag);
  for(String ref:List.of("","   ","short","has space in it","-leading-dash-reference"))assertFalse(gate(Map.of("MEDICURIA_M07_ENABLED","true","MEDICURIA_M07_AUTHORIZATION_REF",ref)).enabled(),ref);
  var g=gate(Map.of("MEDICURIA_M07_ENABLED","true","MEDICURIA_M07_AUTHORIZATION_REF",AUTH));
  assertTrue(g.enabled());assertEquals(AUTH,g.authorizationRef());
  assertEquals("module_not_authorized",assertThrows(SafetyRefused.class,()->gate(Map.of()).authorizationRef()).code());
  Map<String,String> live=new HashMap<>(Map.of("MEDICURIA_M07_ENABLED","true","MEDICURIA_M07_AUTHORIZATION_REF",AUTH));
  var toggled=gate(live);assertTrue(toggled.enabled());live.put("MEDICURIA_M07_ENABLED","false");assertFalse(toggled.enabled(),"a revoked flag takes effect immediately");
  assertThrows(IllegalArgumentException.class,()->new ModuleGate("M7",Map.<String,String>of()::get));
  assertEquals("MEDICURIA_M07_ENABLED",g.enableVariable());assertEquals("MEDICURIA_M07_AUTHORIZATION_REF",g.referenceVariable());
  // the process environment of a test run has neither: the real default is refusal
  assertFalse(ModuleGate.fromEnvironment("M07").enabled());
 }

 @Test void jsonIsStrictClosedAndBounded(){
  for(String bad:List.of("","[]","{\"a\":1,\"a\":2}","{\"a\":1}x","{\"a\":1.5}","{\"a\":1e3}","{\"a\":\"\\u0041\"}","{'a':1}","{\"a\":nul}","{\"a\":01}","{\"a\":\"\u0001\"}","{\"a\":[[[[[[[[1]]]]]]]]}"))
   assertThrows(RuntimeException.class,()->SafetyJson.parseObject(bad),bad);
  assertThrows(RuntimeException.class,()->SafetyJson.parseObject(new byte[]{'{','"','a','"',':','"',(byte)0xC3,(byte)0x28,'"','}'}));
  assertThrows(RuntimeException.class,()->SafetyJson.parseObject("{\"a\":\""+"x".repeat(401)+"\"}"));
  assertThrows(RuntimeException.class,()->SafetyJson.parse(new byte[SafetyJson.MAX_BYTES+1]));
  var ok=SafetyJson.parseObject("{\"a\":[1,{\"b\":null}],\"c\":true,\"d\":\"x\\n\"}");
  assertEquals("{\"a\":[1,{\"b\":null}],\"c\":true,\"d\":\"x\\n\"}",SafetyJson.render(ok));
 }

 private static AllergyModel.Entry entry(String verification,String clinical){
  return new AllergyModel.Entry("allergy",null,null,verification,clinical,"urn:synthetic:substances","S1",null,null,null,List.of(),null,"PATIENT",null,null);
 }
 @Test void fhirInvariantsAndRecordModeAreEnforcedByShapeValidation(){
  Instant now=Instant.now();
  AllergyModel.validate(entry("confirmed","active"),AllergyModel.Mode.RECORD,now);
  for(String[] bad:new String[][]{{"entered-in-error","active"},{"confirmed",null},{"confirmed","bogus"},{"bogus","active"},{"refuted","active"},{"confirmed","resolved"}})
   assertThrows(SafetyRefused.class,()->AllergyModel.validate(entry(bad[0],bad[1]),AllergyModel.Mode.RECORD,now),bad[0]+"/"+bad[1]);
  // corrections need a reason; entered-in-error has no clinicalStatus (ait-2)
  assertThrows(SafetyRefused.class,()->AllergyModel.validate(entry("confirmed","resolved"),AllergyModel.Mode.CORRECT,now));
  var withReason=new AllergyModel.Entry("allergy",null,null,"entered-in-error",null,"urn:synthetic:substances","S1",null,null,null,List.of(),null,"PATIENT",null,"SYNTHETIC_REASON");
  AllergyModel.validate(withReason,AllergyModel.Mode.CORRECT,now);
  // duplicate identity is system+code+version+type, never code alone
  var a=entry("confirmed","active");
  var b=new AllergyModel.Entry("allergy",null,null,"confirmed","active","urn:synthetic:substances","S1","v2",null,null,List.of(),null,"PATIENT",null,null);
  assertFalse(AllergyModel.sameSubstance(a,b));assertTrue(AllergyModel.sameSubstance(a,entry("presumed","active")));
  assertFalse(AllergyModel.sameSubstance(a,new AllergyModel.Entry("intolerance",null,null,"confirmed","active","urn:synthetic:substances","S1",null,null,null,List.of(),null,"PATIENT",null,null)));
  // terminology bindings: absent configuration refuses; it never means "any system"
  assertEquals("terminology_unconfigured",assertThrows(SafetyRefused.class,()->AllergyModel.checkBindings(a,null)).code());
  var cfg=SafetyJson.parseObject("{\"substanceSystems\":[\"urn:synthetic:substances\"],\"manifestationSystems\":[],\"allowUncodedSubstance\":false}");
  AllergyModel.checkBindings(a,cfg);
  assertEquals("terminology_system_not_allowed",assertThrows(SafetyRefused.class,()->AllergyModel.checkBindings(new AllergyModel.Entry("allergy",null,null,"confirmed","active","urn:x","S1",null,null,null,List.of(),null,"PATIENT",null,null),cfg)).code());
  assertEquals("terminology_system_not_allowed",assertThrows(SafetyRefused.class,()->AllergyModel.checkBindings(new AllergyModel.Entry("allergy",null,null,"confirmed","active","urn:synthetic:substances","S1",null,null,null,List.of(new AllergyModel.Reaction("urn:x","R",null,null)),null,"PATIENT",null,null),cfg)).code());
 }

 @Test void configurationShapesAreValidatedAndNoClinicalContentShipsAsADefault(){
  SafetyGovernedConfig.validate(SafetyGovernedConfig.REGISTRY,SafetyPgFixture.registryPayload());
  SafetyGovernedConfig.validate(SafetyGovernedConfig.M07_TERMINOLOGY,SafetyPgFixture.terminologyPayload(false));
  SafetyGovernedConfig.validate(SafetyGovernedConfig.M07_FEED_POLICY,SafetyPgFixture.feedPolicyPayload());
  SafetyGovernedConfig.validate(SafetyGovernedConfig.M07_FEED_CODE_MAP,SafetyPgFixture.feedMapPayload());
  for(String bad:List.of("{}","{\"inputs\":[]}","{\"inputs\":[{\"inputId\":\"x\"}]}","{\"inputs\":[{\"inputId\":\"m07.a_b\",\"sourceModule\":\"M07\",\"sourceField\":\"f.g\",\"affectsDecisions\":[\"D1\"],\"freshnessRuleRef\":null,\"asyncAllowed\":\"no\"}]}"))
   assertThrows(SafetyRefused.class,()->SafetyGovernedConfig.validate(SafetyGovernedConfig.REGISTRY,SafetyJson.parseObject(bad)),bad);
  assertThrows(SafetyRefused.class,()->SafetyGovernedConfig.validate(SafetyGovernedConfig.M07_FEED_POLICY,SafetyJson.parseObject("{\"consumer\":\"M26\",\"includeTypes\":[\"anything\"],\"includeClinicalStatuses\":[\"active\"],\"includeVerificationStatuses\":[\"confirmed\"]}")));
  assertThrows(SafetyRefused.class,()->SafetyGovernedConfig.validate(SafetyGovernedConfig.M07_FEED_CODE_MAP,SafetyJson.parseObject("{\"consumer\":\"M26\",\"mappings\":[{\"system\":\"urn:s\",\"code\":\"A\",\"feedCode\":\"lower\"}]}")));
  assertThrows(SafetyRefused.class,()->SafetyGovernedConfig.validate(SafetyGovernedConfig.FRESHNESS,SafetyJson.parseObject("{\"rules\":[{\"ruleRef\":\"R1\",\"maxAgeSeconds\":0}]}")));
  // the shipped migrations insert no rows: configuration tables are EMPTY by default
  try{
   String v51=Files.readString(Path.of("db/migration/V051__platform_patient_safety_state.sql")),v52=Files.readString(Path.of("db/migration/V052__m07_allergy_intolerance_reconciliation.sql")),v53=Files.readString(Path.of("db/migration/V053__platform_safety_state_m01_hook.sql"));
   for(String sql:List.of(v51,v52,v53))assertFalse(sql.toUpperCase(Locale.ROOT).contains("INSERT INTO SAFETY_GOVERNED_CONFIG"),"no seeded configuration");
   assertFalse(v52.toUpperCase(Locale.ROOT).matches("(?s).*INSERT\\s+INTO\\s+ALLERGY.*"),"no seeded allergy data");
  }catch(java.io.IOException e){fail(e);}
 }

 @Test void theProjectionSatisfiesTheM26AllergyFeedContract()throws Exception{
  UUID tenant=UUID.randomUUID(),patient=UUID.randomUUID();Instant verified=Instant.parse("2026-11-08T12:00:00.123456Z");
  var policy=SafetyPgFixture.feedPolicyPayload();var map=SafetyPgFixture.feedMapPayload();
  var item=new AllergyFeedProjection.ItemView("allergy","active","confirmed","urn:synthetic:substances","S2",null);
  var item2=new AllergyFeedProjection.ItemView("allergy","active","presumed","urn:synthetic:substances","S1",null);
  var res=AllergyFeedProjection.project(tenant,patient,new AllergyFeedProjection.HeadView("HAS_ALLERGIES",7,verified),List.of(item,item2,item),policy,map);
  assertTrue(res.ready());var feed=res.feed();
  // M26 OrderService.Allergies(sourceEventId, sourceVersion>=1, allergenCodes<=64 of ^[A-Z0-9_]{2,40}$, verifiedAt): additionalProperties:false
  assertEquals(List.of("sourceEventId","sourceVersion","allergenCodes","verifiedAt"),new ArrayList<>(feed.keySet()));
  assertDoesNotThrow(()->UUID.fromString((String)feed.get("sourceEventId")));assertTrue((Long)feed.get("sourceVersion")>=1);assertDoesNotThrow(()->Instant.parse((String)feed.get("verifiedAt")));
  assertEquals(List.of("SYNTH_ONE","SYNTH_TWO"),feed.get("allergenCodes"),"distinct and sorted");
  // the contract text of M26 still says what this projection assumes (guards against silent drift)
  Path yaml=Path.of("../../contracts/openapi/medicuria-m26-nutrition-v1.yaml");
  if(Files.exists(yaml)){
   String t=Files.readString(yaml);
   assertTrue(t.contains("Code: {type: string, pattern: '^[A-Z0-9_]{2,40}$'}"));assertTrue(t.contains("required: [sourceEventId, sourceVersion, allergenCodes, verifiedAt]"));
   assertTrue(t.contains("allergenCodes: {type: array, maxItems: 64"));assertEquals(64,AllergyFeedProjection.M26_MAX_CODES);
  }
  // the same version always yields the same event id; the next version a new one
  assertEquals(AllergyFeedProjection.sourceEventId(tenant,patient,7),AllergyFeedProjection.sourceEventId(tenant,patient,7));assertNotEquals(AllergyFeedProjection.sourceEventId(tenant,patient,7),AllergyFeedProjection.sourceEventId(tenant,patient,8));
  // never an empty list from anything but the explicit act; never a silent drop
  var h=new AllergyFeedProjection.HeadView("HAS_ALLERGIES",8,verified);
  assertEquals("REASSESSMENT_REQUIRED",AllergyFeedProjection.project(tenant,patient,h,List.of(new AllergyFeedProjection.ItemView("allergy","resolved","confirmed","urn:synthetic:substances","S1",null)),policy,map).reason());
  assertEquals("UNMAPPED_ENTRY",AllergyFeedProjection.project(tenant,patient,h,List.of(item2,new AllergyFeedProjection.ItemView("allergy","active","confirmed","urn:synthetic:substances","NOMAP",null)),policy,map).reason());
  assertEquals("UNMAPPED_ENTRY",AllergyFeedProjection.project(tenant,patient,h,List.of(new AllergyFeedProjection.ItemView("allergy","active","confirmed",null,null,null)),policy,map).reason());
  assertTrue(AllergyFeedProjection.project(tenant,patient,h,List.of(new AllergyFeedProjection.ItemView("intolerance","active","confirmed","urn:synthetic:substances","NOMAP",null),item2),policy,map).ready(),"entries outside the governed inclusion policy do not block");
  // every list that cannot be expressed as verified codes still yields a transferable, versioned, empty WITHDRAWN message
  var many=new ArrayList<AllergyFeedProjection.ItemView>();var mappings=new ArrayList<Object>();
  for(int i=0;i<=AllergyFeedProjection.M26_MAX_CODES;i++){many.add(new AllergyFeedProjection.ItemView("allergy","active","confirmed","urn:synthetic:substances","N"+i,null));mappings.add(Map.of("system","urn:synthetic:substances","code","N"+i,"feedCode","SYNTH_N"+i));}
  var blocking=new LinkedHashMap<String,AllergyFeedProjection.Result>();
  blocking.put("UNMAPPED_ENTRY",AllergyFeedProjection.project(tenant,patient,h,List.of(item2,new AllergyFeedProjection.ItemView("allergy","active","confirmed",null,null,null)),policy,map));
  blocking.put("REASSESSMENT_REQUIRED",AllergyFeedProjection.project(tenant,patient,h,List.of(),policy,map));
  blocking.put("FEED_UNCONFIGURED",AllergyFeedProjection.project(tenant,patient,h,List.of(item),policy,null));
  blocking.put("TOO_MANY_ENTRIES",AllergyFeedProjection.project(tenant,patient,h,many,policy,Map.of("consumer","M26","mappings",mappings)));
  blocking.forEach((reason,r)->{
   assertEquals(reason,r.reason());assertTrue(r.ready());assertEquals(List.of("sourceEventId","sourceVersion","allergenCodes","verifiedAt","state"),new ArrayList<>(r.feed().keySet()));
   assertEquals("WITHDRAWN",r.feed().get("state"));assertEquals(List.of(),r.feed().get("allergenCodes"));assertEquals(8L,r.feed().get("sourceVersion"));
  });
  // The kitchen gets such a list in the words of the record: every entry that may matter, even outside the inclusion policy, or no words at all.
  var peanut=new AllergyFeedProjection.ItemView("allergy","active","confirmed",null,null,null," Synthetic peanut ");
  var milk=new AllergyFeedProjection.ItemView("intolerance","inactive","unconfirmed","urn:synthetic:substances","NOMAP",null,"Synthetic milk");
  var refuted=new AllergyFeedProjection.ItemView("allergy","active","refuted",null,null,null,"Synthetic refuted");
  for(var r:List.of(AllergyFeedProjection.project(tenant,patient,h,List.of(peanut,milk,refuted),policy,map),AllergyFeedProjection.project(tenant,patient,h,List.of(peanut,milk,refuted),null,null))){
   assertEquals("WITHDRAWN",r.feed().get("state"));assertEquals(List.of(),r.feed().get("allergenCodes"));assertEquals(List.of("Synthetic milk","Synthetic peanut"),r.feed().get("allergyWords"));
  }
  assertFalse(AllergyFeedProjection.project(tenant,patient,h,List.of(peanut,item),null,null).feed().containsKey("allergyWords"),"one entry without words: a partial list is never sent");
  // An explicit "no known allergies" needs no translation list; it is a verified empty list, not a withdrawn one.
  var unconfigured=AllergyFeedProjection.project(tenant,patient,new AllergyFeedProjection.HeadView("NO_KNOWN_ALLERGIES",9,verified),List.of(),null,null);
  assertTrue(unconfigured.ready());assertNull(unconfigured.reason());assertNull(unconfigured.feed().get("state"));assertEquals(List.of(),unconfigured.feed().get("allergenCodes"));
  assertEquals("INVALID_STATE",AllergyFeedProjection.project(tenant,patient,new AllergyFeedProjection.HeadView("NONE",1,verified),List.of(),policy,map).reason());
  var nka=AllergyFeedProjection.project(tenant,patient,new AllergyFeedProjection.HeadView("NO_KNOWN_ALLERGIES",9,verified),List.of(),policy,map);
  assertTrue(nka.ready());assertEquals(List.of(),nka.feed().get("allergenCodes"));
 }
}
