package org.medicuria.production;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.InetAddress;
import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;

/**
 * The start-up gate as a process (docs/engineering/clinical-core-spring-boot-migration.md): a refusal exits 78 with its stable code, before any port
 * is opened. No database: every case is refused while the configuration is read.
 * Synthetic values only.
 */
final class RuntimeStartupRefusalTest {
 private static final String SETTING="MEDICURIA_CLINICAL_RUNTIME",ROOT="org.medicuria.production.ProductionCompositionRoot",SPRING="org.medicuria.boot.ClinicalCoreApplication";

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

 /** A complete configuration with one input missing, and the refusal code that input gives. */
 private static Map<String,String> incomplete(){
  Map<String,String> environment=ProductionStartupRefusalTest.good();
  environment.remove("MEDICURIA_OIDC_AUDIENCE");
  return environment;
 }
 private static String expectedCode(){
  return assertThrows(ProductionStartupRefused.class,()->ProductionConfig.fromEnvironment(incomplete())).code();
 }

 /** The JDK HTTP server was removed: a deployment that still names it is told so, and nothing starts. */
 @Test void aRuntimeOtherThanSpringIsRefusedAndSoIsTheRemovedJdkServer()throws Exception{
  for(String value:new String[]{"jdk","tomcat","Spring","JDK","jdk,spring"}){
   Map<String,String> environment=ProductionStartupRefusalTest.good();
   environment.put(SETTING,value);
   Exit exit=start(ROOT,environment);
   assertEquals(78,exit.code(),value+": "+exit.output());
   assertTrue(exit.output().contains("clinical-core refused to start: clinical_runtime_invalid"),value+": "+exit.output());
  }
 }

 @Test void theSameRefusalWithTheSettingUnsetOrSpringAndFromEitherStartUpClass()throws Exception{
  String expected="clinical-core refused to start: "+expectedCode();
  for(String value:new String[]{null,"","spring"}){
   Map<String,String> environment=incomplete();
   if(value!=null)environment.put(SETTING,value);
   Exit exit=start(ROOT,environment);
   assertEquals(78,exit.code(),value+": "+exit.output());
   assertTrue(exit.output().contains(expected),value+": "+exit.output());
  }
  Exit exit=start(SPRING,incomplete());
  assertEquals(78,exit.code(),exit.output());
  assertTrue(exit.output().contains(expected),exit.output());
 }

 /**
  * The configured port is held by this test. A start-up that reached the web server would fail on the occupied port instead of exiting 78 with its refusal
  * code, and would have logged the server starting.
  */
 @Test void aRefusalComesBeforeAnyPortIsOpened()throws Exception{
  try(ServerSocket held=new ServerSocket(0,1,InetAddress.getByName("127.0.0.1"))){
   for(String mainClass:new String[]{ROOT,SPRING}){
    Map<String,String> environment=incomplete();
    environment.put("MEDICURIA_CLINICAL_PORT",Integer.toString(held.getLocalPort()));
    environment.put(SETTING,"spring");
    Exit exit=start(mainClass,environment);
    assertEquals(78,exit.code(),mainClass+": "+exit.output());
    assertTrue(exit.output().contains("clinical-core refused to start: "+expectedCode()),mainClass+": "+exit.output());
    assertFalse(exit.output().contains("Tomcat")||exit.output().contains("listening on"),mainClass+" started a web server: "+exit.output());
   }
  }
 }
}
