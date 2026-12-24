package org.medicuria.portal;

import java.nio.file.*;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.regex.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.security.oauth2.jwt.*;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Starts the whole service in a process of its own with the environment the compose files give it. The other tests build single classes by hand, so a
 * bean that exists twice, a missing setting or a half-set connection was seen only when the hospital's stack did not come up. No database is needed: the
 * service must start and wait for one.
 */
class PortalStartTest {
 private static final Path STACK=Path.of("..","..","deploy","synthetic");
 private static final String STARTED="portal-start-test-ok";
 @TempDir Path dir;

 @Test void startsWithEveryConnectionOfTheStack()throws Exception{
  Map<String,String> env=stack();
  assertTrue(env.containsKey("MEDICURIA_PORTAL_SCHEDULING_BASE_URL")&&env.containsKey("MEDICURIA_PORTAL_STAFF_NOTICES_TARGETS"),"the compose file was not read as expected");
  // These arrive from init/round3-links.sh, not from compose. The secret FILES stay away on purpose: a worker waits for its secret, it never stops the start.
  for(String peer:List.of("PRIVACY","SCHEDULING","DOCUMENTS"))env.put("MEDICURIA_PORTAL_"+peer+"_CLIENT_SECRET","start-test-only");
  for(String id:List.of("CELL","FACILITY"))env.put("MEDICURIA_PORTAL_PRIVACY_"+id+"_ID","18000000-0000-4000-8000-000000000001");
  start(env);
 }
 @Test void startsWithoutAnyConnectionToAnotherService()throws Exception{
  Map<String,String> env=stack();
  env.keySet().removeIf(k->k.matches("MEDICURIA_PORTAL_(PRIVACY|SCHEDULING|DOCUMENTS|EVENT_RELAY|STAFF_NOTICES|DISPATCHER)_.*"));
  start(env);
 }

 /** The portal's environment in compose.yaml with compose.e2e.yaml over it. */
 private static Map<String,String> stack()throws Exception{
  Map<String,String> env=new TreeMap<>();
  for(String file:List.of("compose.yaml","compose.e2e.yaml")){
   boolean inside=false;
   for(String line:Files.readAllLines(STACK.resolve(file))){
    if(line.matches(" {2}\\S.*")&&!line.startsWith("  #"))inside=line.strip().equals("portal-core:");
    Matcher m=Pattern.compile(" {6}([A-Z][A-Z0-9_]+): (.+)").matcher(line);
    if(inside&&m.matches())env.put(m.group(1),value(m.group(2).strip()));
   }
  }
  env.put("MEDICURIA_PORTAL_DB_PASSWORD","start-test-only");
  env.put("MEDICURIA_PORTAL_PORT","0");
  return env;
 }
 private static String value(String v){
  if(v.equals("*issuer"))return "https://oidc-synthetic.test";
  if(v.startsWith("\"")&&v.endsWith("\""))v=v.substring(1,v.length()-1);
  return v.replaceAll("\\$\\{[A-Z0-9_]+:-([^}]*)}","$1");
 }
 private void start(Map<String,String> env)throws Exception{
  Path log=dir.resolve("start.log");
  ProcessBuilder b=new ProcessBuilder(Path.of(System.getProperty("java.home"),"bin","java").toString(),"-Xmx384m",Service.class.getName())
   .redirectErrorStream(true).redirectOutput(log.toFile());
  b.environment().keySet().removeIf(k->k.startsWith("MEDICURIA_")||k.startsWith("SPRING_"));
  b.environment().putAll(env);
  // As a variable, because the class path is longer than some systems allow on a command line.
  b.environment().put("CLASSPATH",System.getProperty("java.class.path"));
  Process p=b.start();
  try{
   assertTrue(p.waitFor(120,TimeUnit.SECONDS),()->"no end after two minutes:\n"+read(log));
   assertTrue(p.exitValue()==0&&read(log).contains(STARTED),()->"the service did not start:\n"+read(log));
  }finally{p.destroyForcibly();}
 }
 private static String read(Path log){try{return Files.readString(log);}catch(java.io.IOException e){return e.toString();}}

 /** The real service. Only the token decoder is replaced: it reads the sign-in service's address at start, and there is none here. */
 static final class Service {
  public static void main(String[] args){
   var running=new SpringApplicationBuilder(PortalPlatform.class).initializers(context->context.addBeanFactoryPostProcessor(factory->{
    var beans=(DefaultListableBeanFactory)factory;
    beans.removeBeanDefinition("decoder");
    beans.registerSingleton("decoder",(JwtDecoder)token->{throw new BadJwtException("no sign-in service in this test");});
   })).run(args);
   System.out.println(STARTED);
   running.close();
   System.exit(0);
  }
 }
}
