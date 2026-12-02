package org.medicuria.insurance;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.*;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

/** The M19 ledger bearer: it asks for a service-principal token for the request's facility and never returns the staff token. */
class ServicePrincipalBillingLedgerBearerTest{
 private static final String STAFF="staff-token-should-never-leave";
 private HttpServer server;
 private final List<String> forms=new CopyOnWriteArrayList<>();
 private volatile int status=200;
 private volatile String body="{\"access_token\":\"svc.token.1\",\"expires_in\":900}";
 private Instant now=Instant.parse("2026-01-01T00:00:00Z");

 @BeforeEach void up()throws Exception{
  server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  server.createContext("/token",x->{
   forms.add(new String(x.getRequestBody().readAllBytes(),StandardCharsets.UTF_8));
   byte[] b=body.getBytes(StandardCharsets.UTF_8);x.sendResponseHeaders(status,b.length);x.getResponseBody().write(b);x.close();
  });
  server.start();
 }
 @AfterEach void down(){server.stop(0);SecurityContextHolder.clearContext();}
 private ServicePrincipalBillingLedgerBearer bearer(){
  return new ServicePrincipalBillingLedgerBearer(URI.create("http://127.0.0.1:"+server.getAddress().getPort()+"/token"),"m20-ledger","s3cret/+","ops-aud",HttpClient.newHttpClient(),()->now);
 }
 private static void signIn(UUID facility){
  Jwt jwt=Jwt.withTokenValue(STAFF).header("alg","none").subject(UUID.randomUUID().toString()).claim("medicuria_facility",facility.toString()).build();
  SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(jwt,java.util.List.of()));
 }

 @Test void requestsAClientCredentialsTokenForTheRequestFacilityAndCachesIt(){
  UUID fac=UUID.randomUUID();signIn(fac);
  var b=bearer();
  assertEquals("svc.token.1",b.get());
  assertEquals("svc.token.1",b.get(),"cached");
  assertEquals(1,forms.size());
  String form=forms.get(0);
  assertTrue(form.contains("grant_type=client_credentials")&&form.contains("client_id=m20-ledger")&&form.contains("audience=ops-aud")&&form.contains("medicuria_facility="+fac),form);
  assertTrue(form.contains("client_secret=s3cret%2F%2B"),"secret is form-encoded");
  assertFalse(form.contains(STAFF),"the staff token is never sent");
  now=now.plusSeconds(601);
  assertEquals("svc.token.1",b.get());
  assertEquals(2,forms.size(),"expired cache entry is refreshed");
 }
 @Test void eachFacilityGetsItsOwnToken(){
  UUID a=UUID.randomUUID(),z=UUID.randomUUID();var b=bearer();
  signIn(a);b.get();signIn(z);b.get();
  assertEquals(2,forms.size());
 }
 @Test void refusalsAndMalformedResponsesYieldNoToken(){
  signIn(UUID.randomUUID());
  status=401;body="{\"error\":\"invalid_client\"}";assertNull(bearer().get());
  status=200;body="{\"token\":\"x\"}";assertNull(bearer().get());
  body="{\"access_token\":\"x\",\"expires_in\":5}";assertNull(bearer().get(),"too short to use");
 }
 @Test void noVerifiedRequestYieldsNoTokenAndNoCall(){
  assertNull(bearer().get());
  assertTrue(forms.isEmpty());
 }
}
