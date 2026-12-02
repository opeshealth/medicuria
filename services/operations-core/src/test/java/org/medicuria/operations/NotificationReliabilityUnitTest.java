package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.WorkflowViolation;

/** Pure logic: no database, no network, no provider. */
final class NotificationReliabilityUnitTest {
 private final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID();
 private final byte[] key="0123456789abcdef0123456789abcdef".getBytes(StandardCharsets.UTF_8);
 private final byte[] key2="fedcba9876543210fedcba9876543210".getBytes(StandardCharsets.UTF_8);
 private final Instant now=Instant.parse("2026-11-08T10:00:00Z");

 private ProviderSignature sig(){return new ProviderSignature(Map.of("k1",key,"k2",key2),Duration.ofMinutes(5));}
 private void verify(ProviderSignature s,String provider,UUID c,UUID f,String kid,long ts,String hex,byte[] body){
  s.verify(provider,c,f,kid,Long.toString(ts),hex,body,now);
 }
 @Test void validSignatureAcceptedAndRotatedKeyAccepted(){
  byte[] body="{\"a\":1}".getBytes(StandardCharsets.UTF_8);long ts=now.getEpochSecond();
  verify(sig(),"p",cell,facility,"k1",ts,ProviderSignature.sign(key,"p",cell,facility,ts,body),body);
  verify(sig(),"p",cell,facility,"k2",ts,ProviderSignature.sign(key2,"p",cell,facility,ts,body),body);
 }
 @Test void forgedTamperedWrongTenantOldTimestampUnknownKeyAllRejected(){
  byte[] body="{\"a\":1}".getBytes(StandardCharsets.UTF_8);long ts=now.getEpochSecond();
  String good=ProviderSignature.sign(key,"p",cell,facility,ts,body);
  var s=sig();
  assertThrows(WorkflowViolation.class,()->verify(s,"p",cell,facility,"k1",ts,"0".repeat(64),body));
  assertThrows(WorkflowViolation.class,()->verify(s,"p",cell,facility,"k1",ts,good,"{\"a\":2}".getBytes(StandardCharsets.UTF_8)));
  assertThrows(WorkflowViolation.class,()->verify(s,"p",cell,UUID.randomUUID(),"k1",ts,good,body)); // other facility
  assertThrows(WorkflowViolation.class,()->verify(s,"p",UUID.randomUUID(),facility,"k1",ts,good,body)); // other cell
  assertThrows(WorkflowViolation.class,()->verify(s,"other",cell,facility,"k1",ts,good,body));
  long old=ts-3600;
  assertThrows(WorkflowViolation.class,()->verify(s,"p",cell,facility,"k1",old,ProviderSignature.sign(key,"p",cell,facility,old,body),body));
  long future=ts+3600;
  assertThrows(WorkflowViolation.class,()->verify(s,"p",cell,facility,"k1",future,ProviderSignature.sign(key,"p",cell,facility,future,body),body));
  assertThrows(WorkflowViolation.class,()->verify(s,"p",cell,facility,"retired",ts,good,body));
  assertThrows(WorkflowViolation.class,()->verify(s,"p",cell,facility,"k2",ts,good,body)); // signed with k1, claims k2
  assertThrows(WorkflowViolation.class,()->s.verify("p",cell,facility,"k1","not-a-number",good,body,now));
  assertThrows(WorkflowViolation.class,()->verify(s,"p",cell,facility,"k1",ts,good,new byte[ProviderSignature.MAX_BODY+1]));
 }
 @Test void weakKeysAreRefused(){
  assertThrows(IllegalArgumentException.class,()->new ProviderSignature(Map.of("k","short".getBytes()),Duration.ofMinutes(1)));
 }
 @Test void backoffGrowsIsCappedAndJittered(){
  var low=new NotificationRetryPolicy(Duration.ofSeconds(30),Duration.ofMinutes(30),()->0.0);
  var high=new NotificationRetryPolicy(Duration.ofSeconds(30),Duration.ofMinutes(30),()->1.0);
  assertEquals(Duration.ofSeconds(15),low.delayAfter(1));
  assertEquals(Duration.ofSeconds(30),high.delayAfter(1));
  assertEquals(Duration.ofSeconds(60),high.delayAfter(2));
  assertEquals(Duration.ofMinutes(30),high.delayAfter(30));        // capped, no overflow
  assertEquals(Duration.ofMinutes(15),low.delayAfter(30));
  assertTrue(high.delayAfter(5).compareTo(low.delayAfter(5))>0);
  assertThrows(IllegalArgumentException.class,()->high.delayAfter(0));
 }
 @Test void templatesRenderEscapedAndRefusePhiAndInjection(){
  assertEquals("Alert ref a1b2c3d4 severity HIGH",
   NotificationTemplates.render("Alert ref {{reference}} severity {{severity}}",
    Map.of("reference","a1b2c3d4","severity","HIGH"),"sms"));
  assertThrows(WorkflowViolation.class,()->NotificationTemplates.validateTemplateBody("Hi {{patientName}}"));
  assertThrows(WorkflowViolation.class,()->NotificationTemplates.validateTemplateBody("Patient result ready"));
  assertThrows(WorkflowViolation.class,()->NotificationTemplates.validateTemplateBody("Call 0123456789 now"));
  assertThrows(WorkflowViolation.class,()->NotificationTemplates.validateTemplateBody("<script>x</script>"));
  assertThrows(WorkflowViolation.class,()->NotificationTemplates.validateTemplateBody("{{reference"));
  assertThrows(WorkflowViolation.class,()->NotificationTemplates.render("Ref {{reference}}",
   Map.of("reference","<img src=x>"),"email"));
  assertThrows(WorkflowViolation.class,()->NotificationTemplates.render("Ref {{reference}}",
   Map.of("reference","jane@example.org"),"email"));
  assertThrows(WorkflowViolation.class,()->NotificationTemplates.render("Ref {{reference}}",
   Map.of("reference","12345678901"),"sms"));
  assertThrows(WorkflowViolation.class,()->NotificationTemplates.render("Ref {{reference}}",
   Map.of("reference","a\r\nBcc: x"),"email"));
  // French (accents in static text are fine)
  assertEquals("Alerte réf ab12",NotificationTemplates.render("Alerte réf {{reference}}",Map.of("reference","ab12"),"push"));
 }
 @Test void rateLimiterBoundsPerKeyAndFailsClosedUnderKeyFlood(){
  var clock=new MutableClock(now);
  var lim=new NotificationRateLimiter(clock,3);
  assertTrue(lim.tryAcquire("a",2));assertTrue(lim.tryAcquire("a",2));assertFalse(lim.tryAcquire("a",2));
  assertTrue(lim.tryAcquire("b",1));assertTrue(lim.tryAcquire("c",1));
  assertFalse(lim.tryAcquire("d",1));                    // table full: refuse new keys
  clock.advance(Duration.ofMinutes(1));
  assertTrue(lim.tryAcquire("a",2));assertTrue(lim.tryAcquire("d",1)); // window rolled, space freed
 }
 @Test void ssrfAddressClassification() throws Exception{
  for(String bad:List.of("127.0.0.1","10.1.2.3","192.168.0.9","172.16.5.5","169.254.169.254","100.64.0.1","0.0.0.0","::1","fd00::1","fe80::1","224.0.0.1"))
   assertFalse(HttpsNotificationDispatcher.isPublic(InetAddress.getByName(bad)),bad);
  assertTrue(HttpsNotificationDispatcher.isPublic(InetAddress.getByName("93.184.216.34")));
 }
 @Test void dispatcherRefusesUnsafeEndpointsAtConstruction(){
  var json=tools.jackson.databind.json.JsonMapper.builder().build();
  java.util.function.Function<String,List<InetAddress>> pub=h->{try{return List.of(InetAddress.getByName("93.184.216.34"));}catch(Exception e){throw new RuntimeException(e);}};
  java.util.function.Function<String,List<InetAddress>> priv=h->{try{return List.of(InetAddress.getByName("10.0.0.5"));}catch(Exception e){throw new RuntimeException(e);}};
  String secret="a-sufficiently-long-bearer";
  assertThrows(IllegalStateException.class,()->new HttpsNotificationDispatcher("p",java.net.URI.create("http://sms.example.org/x"),Set.of("sms.example.org"),secret,Duration.ofSeconds(1),Duration.ofSeconds(1),pub,json));
  assertThrows(IllegalStateException.class,()->new HttpsNotificationDispatcher("p",java.net.URI.create("https://evil.example.org/x"),Set.of("sms.example.org"),secret,Duration.ofSeconds(1),Duration.ofSeconds(1),pub,json));
  assertThrows(IllegalStateException.class,()->new HttpsNotificationDispatcher("p",java.net.URI.create("https://u:p@sms.example.org/x"),Set.of("sms.example.org"),secret,Duration.ofSeconds(1),Duration.ofSeconds(1),pub,json));
  assertThrows(IllegalStateException.class,()->new HttpsNotificationDispatcher("p",java.net.URI.create("https://sms.example.org/x"),Set.of("sms.example.org"),secret,Duration.ofSeconds(1),Duration.ofSeconds(1),priv,json));
  assertThrows(IllegalStateException.class,()->new HttpsNotificationDispatcher("p",java.net.URI.create("https://sms.example.org/x"),Set.of("sms.example.org"),"short",Duration.ofSeconds(1),Duration.ofSeconds(1),pub,json));
  assertNotNull(new HttpsNotificationDispatcher("p",java.net.URI.create("https://sms.example.org/x"),Set.of("sms.example.org"),secret,Duration.ofSeconds(1),Duration.ofSeconds(1),pub,json));
 }
 @Test void unconfiguredDispatcherFailsClosedAndNeverClaimsSuccess(){
  var r=new NotificationDispatcher.FailClosed().dispatch(new NotificationDispatcher.DispatchRequest(
   UUID.randomUUID(),cell,facility,1,"sms","r","b","t"));
  assertInstanceOf(NotificationDispatcher.DispatchResult.NotConfigured.class,r);
 }
 private static final class MutableClock extends Clock {
  private Instant t;MutableClock(Instant t){this.t=t;}
  void advance(Duration d){t=t.plus(d);}
  public ZoneId getZone(){return ZoneOffset.UTC;}
  public Clock withZone(ZoneId z){return this;}
  public Instant instant(){return t;}
 }
}
