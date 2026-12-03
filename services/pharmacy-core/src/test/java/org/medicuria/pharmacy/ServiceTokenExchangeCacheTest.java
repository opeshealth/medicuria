package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.*;
import org.springframework.security.oauth2.jwt.Jwt;
import org.medicuria.pharmacy.Domain.Actor;
import tools.jackson.databind.json.JsonMapper;

/** The same login-age rule as PR #409 for the BFF: a clinical-core token is not served from memory once the login has reached the limit, minus the safety margin. */
class ServiceTokenExchangeCacheTest {
 static final UUID ACTOR=UUID.randomUUID(),CELL=UUID.randomUUID(),FAC=UUID.randomUUID(),TENANT=UUID.randomUUID();
 static final Actor A=new Actor(ACTOR,CELL,FAC,Set.of(),TENANT,"s".repeat(40));
 static final Instant T0=Instant.parse("2026-11-09T12:00:00Z");
 Instant now=T0;
 Object authTime;Instant exp=T0.plusSeconds(3600);
 final AtomicInteger calls=new AtomicInteger();
 HttpServer server;
 final Clock clock=new Clock(){
  @Override public ZoneId getZone(){return ZoneOffset.UTC;}
  @Override public Clock withZone(ZoneId z){return this;}
  @Override public Instant instant(){return now;}
 };
 @BeforeEach void start()throws Exception{
  server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  server.createContext("/token",x->{
   calls.incrementAndGet();
   byte[] b=("{\"access_token\":\""+"t".repeat(40)+calls.get()+"\",\"issued_token_type\":\"urn:ietf:params:oauth:token-type:access_token\",\"token_type\":\"Bearer\",\"expires_in\":3600}").getBytes(StandardCharsets.UTF_8);
   x.sendResponseHeaders(200,b.length);x.getResponseBody().write(b);x.close();
  });
  server.start();
 }
 @AfterEach void stop(){server.stop(0);}
 ServiceTokenExchange exchange(String limit){
  return new ServiceTokenExchange(HttpClient.newHttpClient(),URI.create("http://127.0.0.1:"+server.getAddress().getPort()+"/token"),"aud","client","secret-synthetic-1",limit,
   token->{
    var b=Jwt.withTokenValue(token).header("alg","RS256").subject(ACTOR.toString()).claim("tenant_id",TENANT.toString()).claim("facility_id",FAC.toString()).issuedAt(now.minusSeconds(1)).expiresAt(exp);
    if(authTime!=null)b.claim("auth_time",authTime);
    return b.build();
   },clock,JsonMapper.builder().build());
 }

 @Test void cachesWithinTheLimitAndStopsAtTheMargin(){
  authTime=T0.getEpochSecond();
  var e=exchange("3600");
  String first=e.tokenFor(A);
  assertEquals(first,e.tokenFor(A),"served from memory while inside the limit");
  assertEquals(1,calls.get());
  now=T0.plusSeconds(839);
  e.tokenFor(A);
  assertEquals(1,calls.get(),"the 840-second cap still governs a fresh login");
  now=T0.plusSeconds(841);
  e.tokenFor(A);
  assertEquals(2,calls.get(),"the cap is unchanged");
 }
 @Test void aLoginCloseToTheLimitLeavesTheCacheAtTheMargin(){
  authTime=T0.minusSeconds(100).getEpochSecond();
  var e=exchange("200");
  e.tokenFor(A);
  now=T0.plusSeconds(79);
  e.tokenFor(A);
  assertEquals(1,calls.get(),"79s is inside limit minus margin");
  now=T0.plusSeconds(81);
  e.tokenFor(A);
  assertEquals(2,calls.get(),"at auth_time + limit - 20 the entry is gone");
 }
 @Test void noCacheWhenTheLoginIsAlreadyPastTheMargin(){
  authTime=T0.minusSeconds(190).getEpochSecond();
  var e=exchange("200");
  e.tokenFor(A);e.tokenFor(A);
  assertEquals(2,calls.get());
 }
 @Test void noCacheWhenTheLimitIsUnavailable(){
  authTime=T0.getEpochSecond();
  for(String missing:new String[]{null,""," ","abc","0","-5","3600s"}){
   int before=calls.get();
   var e=exchange(missing);
   e.tokenFor(A);e.tokenFor(A);
   assertEquals(before+2,calls.get(),"limit="+missing);
  }
 }
 @Test void noCacheWithoutAReadableAuthTime(){
  authTime=null;
  var e=exchange("3600");e.tokenFor(A);e.tokenFor(A);
  assertEquals(2,calls.get());
  authTime="not-a-number";
  int before=calls.get();
  e=exchange("3600");e.tokenFor(A);e.tokenFor(A);
  assertEquals(before+2,calls.get());
 }
 @Test void theTokenExpiryStillShortensTheEntry(){
  authTime=T0.getEpochSecond();exp=T0.plusSeconds(60);
  var e=exchange("3600");e.tokenFor(A);
  now=T0.plusSeconds(39);e.tokenFor(A);
  assertEquals(1,calls.get());
  now=T0.plusSeconds(41);e.tokenFor(A);
  assertEquals(2,calls.get(),"20 seconds before exp");
 }
 @Test void aNumericClaimFromTheDecoderIsAccepted(){
  authTime=(int)T0.getEpochSecond();
  var e=exchange("3600");e.tokenFor(A);e.tokenFor(A);
  assertEquals(1,calls.get());
 }
}
