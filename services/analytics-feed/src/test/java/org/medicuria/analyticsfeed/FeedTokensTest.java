package org.medicuria.analyticsfeed;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.*;

/**
 * The feed renews its access token before it expires, keeps one token per facility, fails when the token endpoint
 * refuses, and needs its configuration. Needs no database.
 */
class FeedTokensTest {
 private HttpServer server;private final AtomicInteger issued=new AtomicInteger();private final List<String> forms=Collections.synchronizedList(new ArrayList<>());
 private String endpoint;
 @BeforeEach void start()throws Exception{
  server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  server.createContext("/token",x->{
   forms.add(new String(x.getRequestBody().readAllBytes(),StandardCharsets.UTF_8));
   byte[] b=("{\"access_token\":\"t"+issued.incrementAndGet()+"\",\"expires_in\":120}").getBytes(StandardCharsets.UTF_8);
   x.sendResponseHeaders(200,b.length);x.getResponseBody().write(b);x.close();
  });
  server.start();endpoint="http://127.0.0.1:"+server.getAddress().getPort()+"/token";
 }
 @AfterEach void stop(){server.stop(0);}
 static final class Moving extends Clock{Instant now=Instant.parse("2026-01-01T00:00:00Z");public ZoneId getZone(){return ZoneOffset.UTC;}public Clock withZone(ZoneId z){return this;}public Instant instant(){return now;}}
 @Test void renewsBeforeExpiryAndKeepsTokensPerFacility()throws Exception{
  Moving clock=new Moving();var tokens=new FeedTokens(endpoint,"feed","secret","medicuria-analytics",clock);
  var a=new Feed.Scope(UUID.randomUUID(),UUID.randomUUID());var b=new Feed.Scope(a.cell(),UUID.randomUUID());
  assertEquals("t1",tokens.token(a));assertEquals("t1",tokens.token(a));assertEquals(1,issued.get());
  assertTrue(forms.getFirst().contains("medicuria_facility="+a.facility())&&forms.getFirst().contains("audience=medicuria-analytics"));
  assertEquals("t2",tokens.token(b));
  clock.now=clock.now.plusSeconds(61);
  assertEquals("t3",tokens.token(a),"a token within a minute of expiry is replaced");
 }
 @Test void refusedEndpointFailsAndConfigIsRequired(){
  server.stop(0);
  var tokens=new FeedTokens(endpoint,"feed","secret","aud",new Moving());
  assertThrows(Exception.class,()->tokens.token(new Feed.Scope(UUID.randomUUID(),UUID.randomUUID())));
  assertThrows(IllegalStateException.class,()->new FeedTokens("http://example.com/t","a","b","c",new Moving()));
  assertThrows(IllegalStateException.class,()->new FeedTokens(endpoint,"","b","c",new Moving()));
 }
}
