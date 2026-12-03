package org.medicuria.operations.mortuary;

import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.operations.mortuary.PatientIdentityGate.Verdict.*;

/** Adapter over the existing M01 GET /api/v1/clinical/patients/{id} contract, against a loopback JDK server. No PostgreSQL, no real M01. */
final class M01HttpPatientIdentityGateTest {
 private HttpServer server;
 private final AtomicReference<String> seenPath=new AtomicReference<>(),seenAuth=new AtomicReference<>(),seenMethod=new AtomicReference<>();
 private final List<String> seenHeaders=new ArrayList<>();
 private int status=200;private String type="application/json";private String body="";private String location=null;private long delayMs=0;

 private M01HttpPatientIdentityGate gate(String token,Duration timeout)throws IOException{
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  server.createContext("/",x->{
   seenPath.set(x.getRequestURI().getRawPath());seenAuth.set(x.getRequestHeaders().getFirst("Authorization"));seenMethod.set(x.getRequestMethod());
   seenHeaders.addAll(x.getRequestHeaders().keySet());
   if(delayMs>0)try{Thread.sleep(delayMs);}catch(InterruptedException e){Thread.currentThread().interrupt();}
   byte[] b=body.getBytes(StandardCharsets.UTF_8);
   x.getResponseHeaders().add("Content-Type",type);
   if(location!=null)x.getResponseHeaders().add("Location",location);
   x.sendResponseHeaders(status,b.length==0?-1:b.length);
   if(b.length>0)x.getResponseBody().write(b);
   x.close();
  });
  server.start();
  return new M01HttpPatientIdentityGate(URI.create("http://127.0.0.1:"+server.getAddress().getPort()),()->token,timeout,JsonMapper.builder().build());
 }
 @AfterEach void stop(){if(server!=null)server.stop(0);}
 private static String patient(UUID id,String status){
  return "{\"patientId\":\""+id+"\",\"identityStatus\":\""+status+"\",\"revision\":3,\"legalName\":\"SYNTHETIC PERSON\",\"dateOfBirth\":\"1980-01-01\",\"lineage\":[]}";
 }

 @Test void mapsTheExistingContractStatusesAndSendsOnlyAServerSideBearerToTheExactPath()throws Exception{
  var g=gate("svc-token",Duration.ofSeconds(3));UUID id=UUID.randomUUID();
  body=patient(id,"VERIFIED");assertEquals(VERIFIED,g.check(id));
  assertEquals("/api/v1/clinical/patients/"+id,seenPath.get());
  assertEquals("Bearer svc-token",seenAuth.get());
  assertEquals("GET",seenMethod.get());
  body=patient(id,"PROVISIONAL");assertEquals(PROVISIONAL,g.check(id));
  body=patient(id,"MERGED");assertEquals(MERGED,g.check(id));
  status=404;body="{\"error\":\"not_found\"}";assertEquals(ABSENT,g.check(id));
  assertTrue(seenHeaders.stream().noneMatch(h->h.toLowerCase().startsWith("x-synq")||h.equalsIgnoreCase("cookie")),"no browser or scope headers are forwarded");
 }
 @Test void everythingThatIsNotACleanMatchingOkIsUnavailable()throws Exception{
  var g=gate("svc-token",Duration.ofSeconds(3));UUID id=UUID.randomUUID();
  for(int s:new int[]{401,403,409,429,500,503}){status=s;body="{}";assertEquals(UNAVAILABLE,g.check(id),"status "+s);}
  status=200;
  body=patient(UUID.randomUUID(),"VERIFIED");assertEquals(UNAVAILABLE,g.check(id),"echo of a different patient id");
  body="{\"identityStatus\":\"VERIFIED\"}";assertEquals(UNAVAILABLE,g.check(id),"missing echo");
  body="{\"patientId\":\""+id+"\"}";assertEquals(UNAVAILABLE,g.check(id),"missing status");
  body=patient(id,"ACTIVE");assertEquals(UNAVAILABLE,g.check(id),"unknown status value");
  body=patient(id,"verified");assertEquals(UNAVAILABLE,g.check(id),"status is case-sensitive");
  body="[1,2]";assertEquals(UNAVAILABLE,g.check(id),"not an object");
  body="not json";assertEquals(UNAVAILABLE,g.check(id),"malformed");
  body=patient(id,"VERIFIED");type="text/html";assertEquals(UNAVAILABLE,g.check(id),"wrong content type");
  type="application/json";
  body="{\"patientId\":\""+id+"\",\"identityStatus\":\"VERIFIED\",\"pad\":\""+"x".repeat(M01HttpPatientIdentityGate.MAX_BODY)+"\"}";
  assertEquals(UNAVAILABLE,g.check(id),"oversized body");
 }
 @Test void redirectsAreNeverFollowed()throws Exception{
  var g=gate("svc-token",Duration.ofSeconds(3));UUID id=UUID.randomUUID();
  status=302;location="http://127.0.0.1:1/elsewhere";body="";
  assertEquals(UNAVAILABLE,g.check(id));
 }
 @Test void aSlowOrDeadM01IsUnavailableWithinTheTimeout()throws Exception{
  var g=gate("svc-token",Duration.ofMillis(300));UUID id=UUID.randomUUID();
  delayMs=1500;body=patient(id,"VERIFIED");
  long t0=System.nanoTime();
  assertEquals(UNAVAILABLE,g.check(id));
  assertTrue((System.nanoTime()-t0)/1_000_000<1400,"returned at the timeout, not after the slow response");
  server.stop(0);
  assertEquals(UNAVAILABLE,g.check(id),"connection refused");
 }
 @Test void blankTokenNullIdAndBadConfigurationFailClosed()throws Exception{
  var g=gate("",Duration.ofSeconds(3));UUID id=UUID.randomUUID();body=patient(id,"VERIFIED");
  assertEquals(UNAVAILABLE,g.check(id),"no credential, no call");
  assertNull(seenPath.get(),"nothing was sent");
  assertEquals(UNAVAILABLE,g.check(null));
  var json=JsonMapper.builder().build();
  assertThrows(IllegalArgumentException.class,()->new M01HttpPatientIdentityGate(URI.create("http://m01.example.org"),()->"t",Duration.ofSeconds(1),json),"plain http only on loopback");
  assertThrows(IllegalArgumentException.class,()->new M01HttpPatientIdentityGate(URI.create("https://user:pw@m01.example.org"),()->"t",Duration.ofSeconds(1),json));
  assertThrows(IllegalArgumentException.class,()->new M01HttpPatientIdentityGate(URI.create("https://m01.example.org?x=1"),()->"t",Duration.ofSeconds(1),json));
  assertThrows(IllegalArgumentException.class,()->new M01HttpPatientIdentityGate(URI.create("https://m01.example.org"),()->"t",Duration.ofSeconds(60),json));
  assertDoesNotThrow(()->new M01HttpPatientIdentityGate(URI.create("https://m01.example.org"),()->"t",Duration.ofSeconds(3),json));
 }
 private static org.springframework.mock.env.MockEnvironment syntheticEnv(){
  return new org.springframework.mock.env.MockEnvironment().withProperty("MEDICURIA_TEST_DEPLOYMENT","true").withProperty("MEDICURIA_SYNTHETIC_DATA_ACK",MortuaryConfig.ACK_PHRASE)
   .withProperty("MEDICURIA_PROFILE","test-deployment").withProperty("spring.datasource.url","jdbc:postgresql://127.0.0.1:5432/m27_synthetic_db");
 }
 @Test void configurationDefaultsToDenyAndRejectsIncompleteOrUnknownModes(){
  var json=JsonMapper.builder().build();var cfg=new MortuaryConfig();var env=new org.springframework.mock.env.MockEnvironment();
  assertEquals(NOT_CONFIGURED,cfg.mortuaryPatientIdentityGate("deny","","",3,json,env).check(UUID.randomUUID()));
  assertEquals(VERIFIED,cfg.mortuaryPatientIdentityGate("synthetic-unlinked","","",3,json,syntheticEnv()).check(UUID.randomUUID()));
  assertThrows(IllegalStateException.class,()->cfg.mortuaryPatientIdentityGate("m01-http","","",3,json,env));
  assertThrows(IllegalStateException.class,()->cfg.mortuaryPatientIdentityGate("m01-http","https://m01.example.org","",3,json,env));
  assertThrows(IllegalStateException.class,()->cfg.mortuaryPatientIdentityGate("allow","","",3,json,env));
  assertThrows(IllegalStateException.class,()->cfg.mortuaryPatientIdentityGate("","","",3,json,env),"an empty mode is not a silent default");
  assertInstanceOf(M01HttpPatientIdentityGate.class,cfg.mortuaryPatientIdentityGate("m01-http","https://m01.example.org","tok",3,json,env));
 }
}
