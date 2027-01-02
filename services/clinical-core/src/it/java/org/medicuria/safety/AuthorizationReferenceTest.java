package org.medicuria.safety;

import java.util.Map;
import org.junit.jupiter.api.Test;
import org.medicuria.imaging.ImagingModuleGate;
import org.medicuria.laboratory.LabModuleGate;
import org.medicuria.nursing.NursingModuleGate;
import static org.junit.jupiter.api.Assertions.*;

/** In hospital mode a value that only fills the place opens no module; in every other mode the gates accept what they accepted before. */
final class AuthorizationReferenceTest {
 private static final String[] PLACEHOLDERS={"SYNTHETIC-CI-NOT-AUTHORIZED","LOCAL-SYNTHETIC-TEST-NOT-AUTHORIZED","SYNTH-AUTH-REF-0001","TEST-2027-001","test1-reference","HPL/CI/0001","not_authorized_yet","example-ref-1","TODO-2027","changeme","CHANGE-ME-1","XXXXXXXX","00000000"};
 private static final String REAL="HPL/DIR/2027-003";

 private static Map<String,String> env(String profile,String module,String ref){
  return Map.of("MEDICURIA_PROFILE",profile,"MEDICURIA_"+module+"_ENABLED","true","MEDICURIA_"+module+"_AUTHORIZATION_REF",ref);
 }
 private static boolean opens(String profile,String module,String ref){
  var env=env(profile,module,ref);
  return switch(module){
   case "M10"->new NursingModuleGate(env::get).authorizationRef().isPresent();
   case "M11"->new LabModuleGate(env::get).enabled();
   case "M12"->ImagingModuleGate.fromEnvironment(env::get).open();
   default->new ModuleGate(module,env::get).enabled();
  };
 }
 @Test void everyClinicalGateRefusesAPlaceholderInHospitalModeOnly(){
  for(String module:new String[]{"M07","M08","M09","M10","M11","M12"}){
   for(String ref:PLACEHOLDERS){
    assertFalse(opens("hospital",module,ref),module+" "+ref);
    assertTrue(opens("test-deployment",module,ref),module+" "+ref);
   }
   assertTrue(opens("hospital",module,REAL),module);
  }
 }
 @Test void ordinaryWordsThatContainOneOfTheseAreNotPlaceholders(){
  for(String v:new String[]{REAL,"DECISION-2027-014","contest/2027/09","Hospital director","Médecin-chef","HPP:CA:2027-01-14"})assertFalse(AuthorizationReference.placeholder(v),v);
  for(String v:new String[]{null,"","--","aaaa"})assertTrue(AuthorizationReference.placeholder(v));
 }
}
