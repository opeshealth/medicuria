package org.medicuria.registration;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.*;
import static org.junit.jupiter.api.Assertions.*;

/** Fail-closed M27 mortality-reference consumer against a loopback JDK HttpServer. Synthetic data only. */
final class MortalityReferenceClientTest {
 private HttpServer server;private volatile int status=200;private volatile String ctype="application/json";private volatile String body="";
 private volatile String redirectTo=null;private final AtomicReference<String> lastPath=new AtomicReference<>(),lastAuth=new AtomicReference<>();
 private final AtomicInteger hits=new AtomicInteger(),redirectedHits=new AtomicInteger();
 private final UUID ref=UUID.randomUUID(),caseId=UUID.randomUUID();

 @BeforeEach void up()throws Exception{
  server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  server.createContext("/api/",ex->{hits.incrementAndGet();lastPath.set(ex.getRequestURI().getPath());lastAuth.set(ex.getRequestHeaders().getFirst("Authorization"));
   if(redirectTo!=null){ex.getResponseHeaders().add("Location",redirectTo);ex.sendResponseHeaders(302,-1);ex.close();return;}
   byte[] b=body.getBytes(StandardCharsets.UTF_8);ex.getResponseHeaders().add("Content-Type",ctype);ex.sendResponseHeaders(status,b.length==0?-1:b.length);
   if(b.length>0)ex.getResponseBody().write(b);ex.close();});
  server.createContext("/elsewhere",ex->{redirectedHits.incrementAndGet();ex.sendResponseHeaders(200,-1);ex.close();});
  server.start();
 }
 @AfterEach void down(){server.stop(0);}
 private MortalityReferenceClient client(){return new MortalityReferenceClient(URI.create("http://127.0.0.1:"+server.getAddress().getPort()),()->"svc-token-1",Duration.ofSeconds(2));}
 private String good(){return "{\"decedentRef\":\""+ref+"\",\"caseId\":\""+caseId+"\",\"state\":\"STORED\",\"version\":3,\"receivedAt\":\"2026-11-08T10:00:00Z\",\"releasedAt\":null,\"deathProofCurrent\":true,\"identityProofCurrent\":false}";}

 @Test void happyPathReportsExactlyWhatM27SaysAndSendsOnlyTheServiceCredential(){
  body=good();var r=client().lookup(ref);
  assertEquals(MortalityReferenceClient.Kind.FOUND,r.kind());
  assertEquals(MortalityReferenceClient.State.STORED,r.reference().state());assertEquals(3L,r.reference().version());
  assertTrue(r.reference().deathProofCurrent());assertFalse(r.reference().identityProofCurrent(),"not inferred upward");assertNull(r.reference().releasedAt());
  assertEquals("/api/v1/operations/M27/decedents/"+ref+"/mortality-reference",lastPath.get());assertEquals("Bearer svc-token-1",lastAuth.get());
 }
 @Test void aNullReferenceNeverCallsOutBecauseNoPatientMappingExists(){
  var r=client().lookup(null);assertEquals(MortalityReferenceClient.Kind.UNAVAILABLE,r.kind());assertEquals(0,hits.get());
 }
 @Test void statusMappingFailsClosed(){
  status=404;assertEquals(MortalityReferenceClient.Kind.NOT_FOUND,client().lookup(ref).kind());
  status=403;assertEquals(MortalityReferenceClient.Kind.DENIED,client().lookup(ref).kind());
  status=401;assertEquals(MortalityReferenceClient.Kind.DENIED,client().lookup(ref).kind());
  for(int s:new int[]{500,503,429,204,201,400}){status=s;var r=client().lookup(ref);assertNotEquals(MortalityReferenceClient.Kind.FOUND,r.kind(),"status "+s);assertNull(r.reference());}
 }
 @Test void aRedirectIsNeverFollowedAndNeverFound(){
  redirectTo="http://127.0.0.1:"+server.getAddress().getPort()+"/elsewhere";
  var r=client().lookup(ref);assertEquals(MortalityReferenceClient.Kind.UNAVAILABLE,r.kind());assertEquals(0,redirectedHits.get());
 }
 @Test void schemaViolationsCollapseToUnavailable(){
  String[] bad={
   good().replace("\""+ref+"\"","\""+UUID.randomUUID()+"\""),                  // echo of another decedent
   good().replace("STORED","BURIED"),                                          // unknown state
   good().replace("\"version\":3","\"version\":0"),                             // version < 1
   good().replace("\"deathProofCurrent\":true","\"deathProofCurrent\":\"yes\""),// wrong type
   good().replace("\"identityProofCurrent\":false","\"identityProofCurrent\":null"),
   good().replace("}",",\"cause\":\"x\"}"),                                    // unknown extra field
   good().replace(",\"identityProofCurrent\":false",""),                       // missing field
   good().replace("\"receivedAt\":\"2026-11-08T10:00:00Z\"","\"receivedAt\":\"yesterday\""),
   good().replace("\"version\":3","\"version\":3,\"version\":4"),               // duplicate key
   good()+" trailing", "[]", "{}", "not json", "{\"decedentRef\":\"a\\u0062\"}"};
  for(String b:bad){body=b;var r=client().lookup(ref);assertEquals(MortalityReferenceClient.Kind.UNAVAILABLE,r.kind(),b);assertNull(r.reference());}
  body=good();ctype="text/html";assertEquals(MortalityReferenceClient.Kind.UNAVAILABLE,client().lookup(ref).kind());
  ctype="application/json";body="{\"x\":\""+"a".repeat(MortalityReferenceClient.MAX_BODY)+"\"}";assertEquals(MortalityReferenceClient.Kind.UNAVAILABLE,client().lookup(ref).kind());
 }
 @Test void credentialProblemsAndTransportFailuresNeverReachTheNetworkOrThrow(){
  for(String t:new String[]{null,"","  ","a b","tok\r\nX-Evil: 1"}){
   int before=hits.get();var c=new MortalityReferenceClient(URI.create("http://127.0.0.1:"+server.getAddress().getPort()),()->t,Duration.ofSeconds(2));
   assertEquals(MortalityReferenceClient.Kind.UNAVAILABLE,c.lookup(ref).kind());assertEquals(before,hits.get());}
  var thrower=new MortalityReferenceClient(URI.create("http://127.0.0.1:"+server.getAddress().getPort()),()->{throw new IllegalStateException("vault down");},Duration.ofSeconds(2));
  assertEquals(MortalityReferenceClient.Kind.UNAVAILABLE,thrower.lookup(ref).kind());
  int port=server.getAddress().getPort();server.stop(0);
  assertEquals(MortalityReferenceClient.Kind.UNAVAILABLE,new MortalityReferenceClient(URI.create("http://127.0.0.1:"+port),()->"t",Duration.ofSeconds(1)).lookup(ref).kind());
 }
 @Test void constructorRejectsInsecureOrAmbiguousTargets(){
  for(String u:new String[]{"http://m27.example.org","ftp://x","https://u:p@m27.example.org","https://m27.example.org?x=1","/relative"})
   assertThrows(IllegalArgumentException.class,()->new MortalityReferenceClient(URI.create(u),()->"t",Duration.ofSeconds(1)),u);
  assertThrows(IllegalArgumentException.class,()->new MortalityReferenceClient(URI.create("https://m27.example.org"),()->"t",Duration.ZERO));
  assertThrows(IllegalArgumentException.class,()->new MortalityReferenceClient(URI.create("https://m27.example.org"),()->"t",Duration.ofMinutes(5)));
  assertNotNull(new MortalityReferenceClient(URI.create("https://m27.example.org"),()->"t",Duration.ofSeconds(3)));
 }
}
