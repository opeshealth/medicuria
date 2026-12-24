package org.medicuria.safety;

import java.io.IOException;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import javax.net.ssl.*;

/**
 * Service tokens are renewed before either their own expiry or their permission grant lapses, whichever is first.
 * The demo issuer gives a 900 second token with a 600 second grant: the reader rejects such a token after 600 seconds,
 * so holding it for 840 seconds refused every M30 formulary read for four minutes in every fourteen.
 * No network: a fake HTTP client answers the token requests. Run: java -ea org.medicuria.safety.IssuedServiceTokenTest
 */
public final class IssuedServiceTokenTest {
 static final class MutableClock extends Clock {
  Instant now;
  MutableClock(Instant now){this.now=now;}
  @Override public ZoneId getZone(){return ZoneOffset.UTC;}
  @Override public Clock withZone(ZoneId z){return this;}
  @Override public Instant instant(){return now;}
 }

 /** Answers every token request with a token whose grant lapses after grantSeconds, and counts the requests. */
 static final class FakeIssuer extends HttpClient {
  final MutableClock clock;final long life,grantSeconds;int requests;
  FakeIssuer(MutableClock clock,long life,long grantSeconds){this.clock=clock;this.life=life;this.grantSeconds=grantSeconds;}
  static String b64(String s){return Base64.getUrlEncoder().withoutPadding().encodeToString(s.getBytes(StandardCharsets.UTF_8));}
  String token(){
   long now=clock.instant().getEpochSecond();
   return b64("{\"alg\":\"none\"}")+"."+b64("{\"iat\":"+now+",\"exp\":"+(now+life)+",\"medicuria_grant_expires\":"+(now+grantSeconds)+",\"n\":"+requests+"}")+"."+Base64.getUrlEncoder().withoutPadding().encodeToString(new byte[256]);
  }
  @SuppressWarnings("unchecked")
  @Override public <T> HttpResponse<T> send(HttpRequest request,HttpResponse.BodyHandler<T> handler){
   requests++;
   byte[] body=("{\"access_token\":\""+token()+"\",\"token_type\":\"Bearer\",\"expires_in\":"+life+"}").getBytes(StandardCharsets.UTF_8);
   return (HttpResponse<T>)new HttpResponse<byte[]>(){
    public int statusCode(){return 200;}
    public HttpRequest request(){return request;}
    public Optional<HttpResponse<byte[]>> previousResponse(){return Optional.empty();}
    public HttpHeaders headers(){return HttpHeaders.of(Map.of("Content-Type",List.of("application/json")),(a,b)->true);}
    public byte[] body(){return body;}
    public Optional<SSLSession> sslSession(){return Optional.empty();}
    public URI uri(){return request.uri();}
    public HttpClient.Version version(){return HttpClient.Version.HTTP_1_1;}
   };
  }
  @Override public Optional<CookieHandler> cookieHandler(){return Optional.empty();}
  @Override public Optional<Duration> connectTimeout(){return Optional.empty();}
  @Override public Redirect followRedirects(){return Redirect.NEVER;}
  @Override public Optional<ProxySelector> proxy(){return Optional.empty();}
  @Override public SSLContext sslContext(){return null;}
  @Override public SSLParameters sslParameters(){return null;}
  @Override public Optional<Authenticator> authenticator(){return Optional.empty();}
  @Override public HttpClient.Version version(){return HttpClient.Version.HTTP_1_1;}
  @Override public Optional<Executor> executor(){return Optional.empty();}
  @Override public <T> CompletableFuture<HttpResponse<T>> sendAsync(HttpRequest r,HttpResponse.BodyHandler<T> h){throw new UnsupportedOperationException();}
  @Override public <T> CompletableFuture<HttpResponse<T>> sendAsync(HttpRequest r,HttpResponse.BodyHandler<T> h,HttpResponse.PushPromiseHandler<T> p){throw new UnsupportedOperationException();}
 }

 static int checks;
 static void check(boolean ok,String what){if(!ok)throw new AssertionError(what);checks++;}
 static IssuedServiceToken holder(Path secret,MutableClock clock,HttpClient http){
  return new IssuedServiceToken("https://oidc.example.test","https://oidc.example.test/token","m08-content",secret,"content",clock,http);
 }

 public static void main(String[] args)throws Exception{
  Path secret=Files.createTempFile("m08-secret",".txt");
  try{
   Files.writeString(secret,"synthetic-test-secret");
   UUID facility=UUID.randomUUID();

   // Grant shorter than the token: renewed once the grant is within the reserve of lapsing.
   var clock=new MutableClock(Instant.parse("2026-12-13T10:00:00Z"));
   var issuer=new FakeIssuer(clock,900,600);
   var tokens=holder(secret,clock,issuer);
   String first=tokens.forFacility(facility);
   check(issuer.requests==1,"the first call asks the issuer");
   clock.now=clock.now.plusSeconds(500);
   check(tokens.forFacility(facility).equals(first)&&issuer.requests==1,"a token well inside its grant is reused");
   clock.now=clock.now.plusSeconds(60);
   String second=tokens.forFacility(facility);
   check(issuer.requests==2&&!second.equals(first),"560 s into a 600 s grant the token is renewed, not held until 840 s");
   clock.now=clock.now.plusSeconds(150);
   check(tokens.forFacility(facility).equals(second)&&issuer.requests==2,"the renewed token is reused while its own grant lasts");

   // Grant longer than the token: the token's own expiry still decides.
   var clock2=new MutableClock(Instant.parse("2026-12-13T10:00:00Z"));
   var issuer2=new FakeIssuer(clock2,300,900);
   var tokens2=holder(secret,clock2,issuer2);
   tokens2.forFacility(facility);
   clock2.now=clock2.now.plusSeconds(230);
   tokens2.forFacility(facility);
   check(issuer2.requests==1,"a token is reused until its own reserve");
   clock2.now=clock2.now.plusSeconds(20);
   tokens2.forFacility(facility);
   check(issuer2.requests==2,"a token is renewed 60 s before its own expiry");

   // A grant that is already within the reserve when the token arrives is unusable.
   var clock3=new MutableClock(Instant.parse("2026-12-13T10:00:00Z"));
   var tokens3=holder(secret,clock3,new FakeIssuer(clock3,900,30));
   boolean refused=false;
   try{tokens3.forFacility(facility);}catch(IOException e){refused=true;}
   check(refused,"a token whose grant lapses within the reserve is refused");

   // A discarded token is asked for again.
   var issuer4=new FakeIssuer(clock,900,600);
   var tokens4=holder(secret,clock,issuer4);
   tokens4.forFacility(facility);tokens4.discard(facility);tokens4.forFacility(facility);
   check(issuer4.requests==2,"a discarded token is asked for again");

   // The start-up line and the payment question tell a billing service that is down from one that refuses.
   var asker=new org.medicuria.security.TrustedAccessContext(UUID.randomUUID(),facility,UUID.randomUUID(),Set.of(),Set.of());
   for(boolean down:new boolean[]{true,false}){
    ServiceReader reader=(a,path)->{throw down?new SafetyRefused("unavailable"):new ServiceReader.Answered(403);};
    var answer=org.medicuria.workflowrules.ServicePayment.over(reader).read(asker,org.medicuria.workflowrules.ServicePayment.LAB,List.of(facility),List.of());
    check(down?answer==null:answer!=null&&"NOT_CHARGED".equals(answer.together(List.of(facility))),"down lets the service go on, refused holds it");
   }
  }finally{Files.deleteIfExists(secret);}
  System.out.println("IssuedServiceTokenTest: "+checks+" checks passed");
 }
}
