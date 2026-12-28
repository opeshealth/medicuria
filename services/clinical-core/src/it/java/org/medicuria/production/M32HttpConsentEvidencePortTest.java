package org.medicuria.production;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * The clinical service asks the privacy service for a consent decision: only an explicit "allowed" counts, and every
 * failure is a refusal. Uses a small HTTP server inside the test. Needs no database.
 */
class M32HttpConsentEvidencePortTest {
 private static final UUID T=UUID.randomUUID(),F=UUID.randomUUID(),A=UUID.randomUUID(),P=UUID.randomUUID();
 private static final TrustedAccessContext ACTOR=new TrustedAccessContext(T,F,A,Set.of("patient:read"),Set.of(P));
 private static final Instant NOW=Instant.parse("2026-11-09T10:00:00Z");
 private static final String TOKEN="a".repeat(900)+".b.c";
 private HttpServer server;
 private volatile int evaluateStatus=200,tokenStatus=200;private volatile String answer="{\"allowed\":true,\"evaluatedAt\":\"2026-11-09T10:00:00Z\"}";
 private final AtomicInteger evaluateCalls=new AtomicInteger(),tokenCalls=new AtomicInteger();
 private volatile String lastQuery="",lastAuth="",lastForm="";

 private void reply(HttpExchange x,int status,String body)throws IOException{byte[] b=body.getBytes(StandardCharsets.UTF_8);x.getResponseHeaders().set("Content-Type","application/json");x.sendResponseHeaders(status,b.length);try(var o=x.getResponseBody()){o.write(b);}}
 @BeforeEach void up()throws Exception{
  server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  server.createContext("/token",x->{tokenCalls.incrementAndGet();lastForm=new String(x.getRequestBody().readAllBytes(),StandardCharsets.UTF_8);reply(x,tokenStatus,"{\"access_token\":\""+TOKEN+"\",\"token_type\":\"Bearer\",\"expires_in\":900}");});
  server.createContext("/api/v1/privacy/authorization/evaluate",x->{evaluateCalls.incrementAndGet();lastQuery=x.getRequestURI().getRawQuery();lastAuth=x.getRequestHeaders().getFirst("Authorization");reply(x,evaluateStatus,answer);});
  server.start();
 }
 @AfterEach void down(){server.stop(0);}
 private M32HttpConsentEvidencePort port()throws Exception{
  var f=Files.createTempFile("m32",".txt");
  Files.writeString(f,"# synthetic\npatient.demographics|SYNTHETIC_P|SYNTHETIC_R|READ\n");
  URI base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
  return new M32HttpConsentEvidencePort(base,base.resolve("/token"),"client","secret-value","aud",M32HttpConsentEvidencePort.loadPolicy(f),HttpClient.newHttpClient());
 }
 @Test void onlyExplicitAllowIsPositive()throws Exception{
  var d=port().evaluate(ACTOR,P,"patient.demographics",NOW).orElseThrow();
  assertTrue(d.consentOrLegalBasisVerified()&&d.purposeApproved());
  assertEquals(NOW.plusSeconds(60),d.validUntil());
  assertEquals("subject="+P+"&purpose=SYNTHETIC_P&recipient=SYNTHETIC_R&operation=READ",lastQuery);
  assertEquals("Bearer "+TOKEN,lastAuth);
  assertTrue(lastForm.contains("grant_type=client_credentials")&&lastForm.contains("medicuria_facility="+F),lastForm);
  answer="{\"allowed\":false,\"evaluatedAt\":\"2026-11-09T10:00:00Z\"}";
  assertTrue(port().evaluate(ACTOR,P,"patient.demographics",NOW).isEmpty());
  answer="{\"allowed\":\"true\"}";
  assertTrue(port().evaluate(ACTOR,P,"patient.demographics",NOW).isEmpty(),"only boolean true counts");
 }
 @Test void unmappedCapabilityIsRefusedWithoutCallingM32()throws Exception{
  assertTrue(port().evaluate(ACTOR,P,"note.read",NOW).isEmpty());
  assertEquals(0,evaluateCalls.get());
 }
 /** The care line and an older line for the same capability: either may allow, and a refusal by the patient ends the question. */
 @Test void severalLinesAreAskedInOrderAndARefusalStopsThem()throws Exception{
  var f=Files.createTempFile("m32",".txt");
  Files.writeString(f,"note.read|CARE|CARE_TEAM|READ\nnote.read|SYNTHETIC_P|SYNTHETIC_R|READ\n");
  URI base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
  var p=new M32HttpConsentEvidencePort(base,base.resolve("/token"),"client","secret-value","aud",M32HttpConsentEvidencePort.loadPolicy(f),HttpClient.newHttpClient());
  assertTrue(p.evaluate(ACTOR,P,"note.read",NOW).isPresent());
  assertEquals("subject="+P+"&purpose=CARE&recipient=CARE_TEAM&operation=READ",lastQuery);assertEquals(1,evaluateCalls.get());
  answer="{\"allowed\":false,\"blocked\":false}";
  assertTrue(p.evaluate(ACTOR,P,"note.read",NOW).isEmpty());
  assertEquals("subject="+P+"&purpose=SYNTHETIC_P&recipient=SYNTHETIC_R&operation=READ",lastQuery);assertEquals(3,evaluateCalls.get());
  answer="{\"allowed\":false,\"blocked\":true}";
  assertTrue(p.evaluate(ACTOR,P,"note.read",NOW).isEmpty());assertEquals(4,evaluateCalls.get(),"the older line is not asked after a refusal");
  Files.writeString(f,"note.read|CARE|CARE_TEAM|READ\nnote.read|CARE|CARE_TEAM|READ\n");
  assertThrows(IOException.class,()->M32HttpConsentEvidencePort.loadPolicy(f),"the same line twice");
 }
 @Test void failuresAreRefusals()throws Exception{
  evaluateStatus=500;
  assertTrue(port().evaluate(ACTOR,P,"patient.demographics",NOW).isEmpty());
  evaluateStatus=200;tokenStatus=401;
  assertTrue(port().evaluate(ACTOR,P,"patient.demographics",NOW).isEmpty());
  answer="not json";tokenStatus=200;
  assertTrue(port().evaluate(ACTOR,P,"patient.demographics",NOW).isEmpty());
 }
 /** Neither opens anything; only a missing answer may be told to staff as "the consent check does not answer". */
 @Test void noAnswerIsToldApartFromARefusal()throws Exception{
  evaluateStatus=500;assertTrue(port().reply(ACTOR,P,"patient.demographics",NOW).unanswered());
  evaluateStatus=200;tokenStatus=401;assertTrue(port().reply(ACTOR,P,"patient.demographics",NOW).unanswered());
  tokenStatus=200;answer="not json";
  var silent=port().reply(ACTOR,P,"patient.demographics",NOW);assertTrue(silent.unanswered());assertTrue(silent.decision().isEmpty());
  answer="{\"allowed\":false}";assertFalse(port().reply(ACTOR,P,"patient.demographics",NOW).unanswered());
  answer="{\"allowed\":false,\"blocked\":true}";assertFalse(port().reply(ACTOR,P,"patient.demographics",NOW).unanswered());
  assertFalse(port().reply(ACTOR,P,"note.read",NOW).unanswered(),"a right without a policy line is a refusal");
 }
 @Test void tokenIsCachedPerFacility()throws Exception{
  var p=port();
  p.evaluate(ACTOR,P,"patient.demographics",NOW);p.evaluate(ACTOR,P,"patient.demographics",NOW);
  assertEquals(1,tokenCalls.get());
 }
 @Test void missingConfigurationRefusesToBuild(){
  assertThrows(RuntimeException.class,()->new M32HttpConsentEvidencePort.Factory().create(Map.of()));
 }
}
