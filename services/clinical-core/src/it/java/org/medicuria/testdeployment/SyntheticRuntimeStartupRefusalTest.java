package org.medicuria.testdeployment;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;

/**
 * The test-stack start-up as a process: a refusal exits 78 with its stable code before any web server starts. No database and no roster file: every case is refused while the environment is read.
 */
final class SyntheticRuntimeStartupRefusalTest {
 private static final String SETTING="MEDICURIA_CLINICAL_RUNTIME",ROOT="org.medicuria.testdeployment.SyntheticTestCompositionRoot",
  SPRING="org.medicuria.testdeployment.SyntheticClinicalCoreApplication";

 private record Exit(int code,String output){}

 /** Runs a start-up class in its own JVM with exactly this MEDICURIA_* environment. */
 private static Exit start(String mainClass,Map<String,String> environment)throws Exception{
  String java=Path.of(System.getProperty("java.home"),"bin",System.getProperty("os.name").startsWith("Windows")?"java.exe":"java").toString();
  ProcessBuilder builder=new ProcessBuilder(java,"-Xmx128m","-cp",System.getProperty("java.class.path"),mainClass).redirectErrorStream(true);
  builder.environment().keySet().removeIf(name->name.startsWith("MEDICURIA_")||name.startsWith("SERVER_")||name.startsWith("SPRING_"));
  builder.environment().putAll(environment);
  Process process=builder.start();
  process.getOutputStream().close();
  try{
   String output=new String(process.getInputStream().readAllBytes(),StandardCharsets.UTF_8);
   assertTrue(process.waitFor(60,TimeUnit.SECONDS),"the start-up must end by itself");
   return new Exit(process.exitValue(),output);
  }finally{process.destroyForcibly();}
 }

 /** The JDK HTTP server was removed: a deployment that still names it is told so, and nothing starts. */
 @Test void aRuntimeOtherThanSpringIsRefusedAndSoIsTheRemovedJdkServer()throws Exception{
  for(String value:new String[]{"jdk","tomcat","Spring","JDK"}){
   Exit exit=start(ROOT,Map.of(SETTING,value));
   assertEquals(78,exit.code(),value+": "+exit.output());
   assertTrue(exit.output().contains("synthetic test deployment refused: clinical_runtime_invalid"),value+": "+exit.output());
  }
 }

 /** The hospital mode as a process: nothing set, a test switch beside it, or no authorization. */
 @Test void theHospitalModeRefusesAsAProcess()throws Exception{
  String hospital="org.medicuria.hospital.HospitalClinicalCoreApplication";
  for(var c:Map.of("profile_not_hospital",Map.<String,String>of(),"test_switch_present",Map.of("MEDICURIA_PROFILE","hospital","MEDICURIA_TEST_DEPLOYMENT","true"),
    "authorization_reference_missing",Map.of("MEDICURIA_PROFILE","hospital")).entrySet()){
   Exit exit=start(hospital,c.getValue());
   assertEquals(78,exit.code(),exit.output());assertTrue(exit.output().contains("hospital deployment refused: "+c.getKey()),exit.output());
   assertFalse(exit.output().contains("listening on"),exit.output());
  }
 }

 /** With nothing but the runtime set (or not set at all), the first gate (the test-deployment flag) refuses, whichever start-up class. */
 @Test void theSameRefusalFromEitherStartUpClassAndNoWebServerStarts()throws Exception{
  String expected="synthetic test deployment refused: test_deployment_flag_missing";
  for(String[] run:new String[][]{{ROOT,null},{ROOT,"spring"},{SPRING,"spring"},{SPRING,null}}){
   Exit exit=start(run[0],run[1]==null?Map.of():Map.of(SETTING,run[1]));
   assertEquals(78,exit.code(),run[0]+": "+exit.output());
   assertTrue(exit.output().contains(expected),run[0]+": "+exit.output());
   assertFalse(exit.output().contains("Tomcat")||exit.output().contains("listening on"),run[0]+" started a web server: "+exit.output());
  }
 }
}
