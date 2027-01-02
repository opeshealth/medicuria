package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.stereotype.Component;

/**
 * Issue #71 modules are dark by default: 503 module_not_authorized unless both settings are present and valid. The modules the
 * hospital owner switched on (11 December 2026) are the exception: on unless MEDICURIA_&lt;M&gt;_ENABLED is exactly "false".
 */
final class Issue71ModuleGateFilterTest {
 private static final String REF="ISSUE-71/test-only-ref";
 private static MockHttpServletResponse call(Map<String,String> env,String uri)throws Exception{
  var filter=new Issue71ModuleGateFilter(env::get);
  var response=new MockHttpServletResponse();
  var chain=new MockFilterChain();
  filter.doFilter(new MockHttpServletRequest("GET",uri),response,chain);
  if(chain.getRequest()!=null)response.setStatus(299);
  return response;
 }
 private static void assertDark(Map<String,String> env,String uri)throws Exception{
  var r=call(env,uri);
  assertEquals(503,r.getStatus(),uri);
  assertTrue(r.getContentAsString().contains("module_not_authorized"),uri);
 }
 private static boolean ownerEnabled(String module){return Issue71ModuleGateFilter.OWNER_ENABLED.contains(module);}
 @Test void everyGatedPrefixIsDarkByDefaultUnlessTheOwnerSwitchedItOn()throws Exception{
  for(var e:Issue71ModuleGateFilter.GATED.entrySet()){
   String prefix=e.getKey();
   if(ownerEnabled(e.getValue())){
    assertEquals(299,call(Map.of(),prefix).getStatus(),prefix);
    assertEquals(299,call(Map.of(),prefix+"/anything").getStatus(),prefix);
   }else{assertDark(Map.of(),prefix);assertDark(Map.of(),prefix+"/anything");}
  }
 }
 @Test void ownerEnabledModulesAreOffOnlyWhenSwitchedOff()throws Exception{
  for(var e:Issue71ModuleGateFilter.GATED.entrySet()){
   if(!ownerEnabled(e.getValue()))continue;
   String on="MEDICURIA_"+e.getValue()+"_ENABLED";
   assertDark(Map.of(on,"false"),e.getKey()+"/x");
   assertEquals(299,call(Map.of(on,"true"),e.getKey()+"/x").getStatus(),e.getKey());
   assertEquals(299,call(Map.of(on,"FALSE"),e.getKey()+"/x").getStatus(),e.getKey());
  }
 }
 @Test void bothSettingsAreRequiredAndValidated(){
  Issue71ModuleGateFilter.GATED.forEach((prefix,m)->{try{
   if(ownerEnabled(m))return;
   String on="MEDICURIA_"+m+"_ENABLED",ref="MEDICURIA_"+m+"_AUTHORIZATION_REF";
   assertDark(Map.of(on,"true"),prefix);
   assertDark(Map.of(ref,REF),prefix);
   assertDark(Map.of(on,"TRUE",ref,REF),prefix);
   assertDark(Map.of(on,"true",ref,"short"),prefix);
   assertDark(Map.of(on,"true",ref,"has space in it"),prefix);
   assertEquals(299,call(Map.of(on,"true",ref,REF),prefix+"/x").getStatus());
  }catch(Exception e){throw new AssertionError(e);}});
 }
 @Test void revocationTakesEffectOnTheNextRequest()throws Exception{
  var entry=Issue71ModuleGateFilter.GATED.entrySet().iterator().next();
  var env=new HashMap<>(Map.of("MEDICURIA_"+entry.getValue()+"_ENABLED","true","MEDICURIA_"+entry.getValue()+"_AUTHORIZATION_REF",REF));
  var filter=new Issue71ModuleGateFilter(env::get);
  var chain=new MockFilterChain();
  filter.doFilter(new MockHttpServletRequest("GET",entry.getKey()),new MockHttpServletResponse(),chain);
  assertNotNull(chain.getRequest());
  env.put("MEDICURIA_"+entry.getValue()+"_ENABLED","false");
  assertDark(env,entry.getKey());
 }
 @Test void pathTricksDoNotReachAGatedRoute()throws Exception{
  for(var e:Issue71ModuleGateFilter.GATED.entrySet()){
   String prefix=e.getKey();
   var off=Map.of("MEDICURIA_"+e.getValue()+"_ENABLED","false");
   assertDark(off,"/"+prefix);
   assertDark(off,prefix+";v=1/x");
   assertDark(off,prefix.replaceFirst("/api","/%61pi")+"/x");
  }
  assertDark(Map.of(),"/%zz");
 }
 @Test void ungatedRoutesAreUntouched()throws Exception{
  assertEquals(299,call(Map.of(),"/api/v1/operations/M27/x").getStatus());
  assertEquals(299,call(Map.of(),"/actuator/health").getStatus());
 }
 @Test void filterIsARegisteredBeanFirstInTheChain(){
  assertNotNull(Issue71ModuleGateFilter.class.getAnnotation(Component.class));
  assertEquals(org.springframework.core.Ordered.HIGHEST_PRECEDENCE,new Issue71ModuleGateFilter().getOrder());
  assertTrue(Issue71ModuleGateFilter.class.getPackageName().startsWith(OperationsApplication.class.getPackageName()));
 }
 /** In hospital mode a value that only fills the place opens nothing; elsewhere nothing changes. */
 @Test void aPlaceholderIsNoReferenceInHospitalMode(){
  for(String m:new java.util.TreeSet<>(Issue71ModuleGateFilter.GATED.values())){
   String on="MEDICURIA_"+m+"_ENABLED",ref="MEDICURIA_"+m+"_AUTHORIZATION_REF";
   for(String v:new String[]{"SYNTHETIC-CI-NOT-AUTHORIZED","TEST-2027-001","example-ref-1","TODO-2027","changeme","XXXXXXXX"}){
    assertFalse(Issue71ModuleGateFilter.authorized(m,Map.of("MEDICURIA_PROFILE","hospital",on,"true",ref,v)::get),m+" "+v);
    assertTrue(Issue71ModuleGateFilter.authorized(m,Map.of("MEDICURIA_PROFILE","test-deployment",on,"true",ref,v)::get),m+" "+v);
   }
   assertTrue(Issue71ModuleGateFilter.authorized(m,Map.of("MEDICURIA_PROFILE","hospital",on,"true",ref,"HPL/DIR/2027-003")::get),m);
  }
 }
}
