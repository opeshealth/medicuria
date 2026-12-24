package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.time.*;
import java.util.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.Test;

/**
 * Hospital time: without a connection the deployment's time zone applies; otherwise the hospital's own zone is followed
 * within a minute and survives an outage. The scheduling service is a small HTTP server inside the test. Needs no
 * database.
 */
class FacilityZonesTest {
 static final class Ticking extends Clock{
  Instant now=Instant.parse("2026-12-03T10:00:00Z");
  public ZoneId getZone(){return ZoneOffset.UTC;}public Clock withZone(ZoneId z){return this;}public Instant instant(){return now;}
 }
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID();
 @Test void withoutAConnectionTheDeploymentZoneAppliesAndNoneIsGuessed(){
  assertEquals(Optional.of(ZoneId.of("Africa/Nairobi")),FacilityZones.from(Map.of(),"X_","Africa/Nairobi",Clock.systemUTC()).read(cell,facility));
  assertEquals(Optional.empty(),FacilityZones.from(Map.of(),"X_","",Clock.systemUTC()).read(cell,facility));
  assertThrows(IllegalStateException.class,()->FacilityZones.from(Map.of("X_SCHEDULING_BASE_URL","https://m02.test"),"X_","",Clock.systemUTC()));
 }
 @Test void theM02ZoneIsFollowedWithinAMinuteAndSurvivesAnOutage()throws Exception{
  var answer=new AtomicReference<>("{\"configured\":false}");var status=new AtomicInteger(503);var asked=new AtomicInteger();var form=new AtomicReference<String>();
  HttpServer s=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  s.createContext("/token",x->{form.set(new String(x.getRequestBody().readAllBytes()));byte[] b="{\"access_token\":\"t\",\"expires_in\":300}".getBytes();x.sendResponseHeaders(200,b.length);x.getResponseBody().write(b);x.close();});
  s.createContext("/api/v1/scheduling/facility/settings",x->{asked.incrementAndGet();byte[] b=answer.get().getBytes();x.sendResponseHeaders("Bearer t".equals(x.getRequestHeaders().getFirst("Authorization"))?status.get():401,b.length);x.getResponseBody().write(b);x.close();});
  s.start();
  try{
   String base="http://127.0.0.1:"+s.getAddress().getPort();var clock=new Ticking();
   var zones=FacilityZones.from(Map.of("X_SCHEDULING_BASE_URL",base,"X_SCHEDULING_TOKEN_ENDPOINT",base+"/token","X_SCHEDULING_CLIENT_ID","c","X_SCHEDULING_CLIENT_SECRET","s","X_SCHEDULING_AUDIENCE","m02"),"X_","UTC",clock);
   assertEquals(Optional.empty(),zones.read(cell,facility),"an outage before the first answer is not the deployment zone");
   status.set(200);clock.now=clock.now.plusSeconds(11);
   assertEquals(Optional.of(ZoneId.of("UTC")),zones.read(cell,facility),"M02 has no zone yet");
   assertTrue(form.get().contains("medicuria_facility="+facility)&&form.get().contains("medicuria_cell="+cell));
   answer.set("{\"configured\":true,\"timeZone\":\"America/Toronto\",\"version\":1}");clock.now=clock.now.plusSeconds(61);
   int before=asked.get();
   assertEquals(Optional.of(ZoneId.of("UTC")),zones.read(cell,facility),"the known zone answers at once, the new one is fetched beside the work");
   ZoneId now=null;
   for(int i=0;i<200&&!ZoneId.of("America/Toronto").equals(now);i++){Thread.sleep(25);now=zones.read(cell,facility).orElse(null);}
   assertEquals(ZoneId.of("America/Toronto"),now);
   assertEquals(before+1,asked.get(),"however many reads arrive, the other service is asked once");
   status.set(503);clock.now=clock.now.plusSeconds(61);
   assertEquals(Optional.of(ZoneId.of("America/Toronto")),zones.read(cell,facility));
  }finally{s.stop(0);}
 }
}
