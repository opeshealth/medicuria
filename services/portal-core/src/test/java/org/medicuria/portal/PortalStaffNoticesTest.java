package org.medicuria.portal;

import java.nio.file.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/** Staff are told inside the platform that a patient wrote or asked for something: one message per event, without the patient's name or words. */
class PortalStaffNoticesTest {
 private static final UUID CELL=UUID.randomUUID(),FAC=UUID.randomUUID();
 private static final String SECRET="my private words";
 private final JsonMapper json=JsonMapper.builder().build();
 private static PortalOutboxDispatcher.Event event(String type){
  return new PortalOutboxDispatcher.Event(UUID.randomUUID(),CELL,FAC,type,UUID.randomUUID(),"{\"text\":\""+SECRET+"\"}",1,"2026-12-24T10:00:00.000000Z");
 }
 private PortalStaffNotices notices(){return new PortalStaffNotices(json,Map.of(),CellPlacements.from(k->null));}

 @Test void offWithoutSettingsAndHalfConfiguredFailsLoudly(){
  assertFalse(notices().enabled());
  assertThrows(IllegalStateException.class,()->new PortalStaffNotices(json,Map.of("MEDICURIA_PORTAL_STAFF_NOTICES_TARGETS","https://operations.example/x"),CellPlacements.from(k->null)));
 }
 @Test void everyRequestOfAPatientHasItsWordsInBothLanguagesAndNoContent(){
  for(String type:List.of("m18.thread.OPEN","m18.thread.POST","m18.thread.ATTACH_FILE","m18.appointment.REQUEST","m18.appointment.CANCEL","m18.correction.OPEN",
    "m18.proxy_request.REQUESTED","m18.profile_request.REQUESTED")){
   var e=event(type);String body=notices().body(e);var m=json.readTree(body);
   assertEquals("role:PATIENT_PORTAL_DESK",m.get("recipientRef").asString());
   assertEquals(e.outboxId().toString(),m.get("commandId").asString());
   assertTrue(m.get("link").asString().matches("/workforce(/[A-Za-z0-9_-]{1,64}){1,6}"));
   assertTrue(m.get("title").asString().contains(" / Un patient "));assertTrue(m.get("title").asString().length()<=200);
   assertFalse(body.contains(SECRET));assertFalse(body.contains(e.aggregateId().toString()));
  }
 }
 @Test void whatStaffDidThemselvesHasNoMessage(){
  for(String type:List.of("m18.thread.REPLY","m18.appointment.CONFIRM","m18.consent_choice.GIVEN_SMS_MESSAGES"))
   assertThrows(IllegalStateException.class,()->notices().body(event(type)));
 }
 @Test void aRepeatIsHeldAndARefusalWaits(@TempDir Path dir)throws Exception{
  Path secret=Files.writeString(dir.resolve("s"),"secret");
  Set<String> kept=ConcurrentHashMap.newKeySet();int[] refuse={0};
  var server=com.sun.net.httpserver.HttpServer.create(new java.net.InetSocketAddress("127.0.0.1",0),0);
  server.createContext("/token",x->answer(x,200,"{\"access_token\":\"t\",\"expires_in\":900}"));
  server.createContext("/compose",x->{
   String id=json.readTree(x.getRequestBody().readAllBytes()).get("commandId").asString();
   if(refuse[0]!=0)answer(x,refuse[0],"{\"error\":\"version_conflict\"}");
   else if(kept.add(id))answer(x,201,"{}");else answer(x,409,"{\"error\":\"idempotency_collision\"}");
  });
  server.start();
  try{
   String at="http://127.0.0.1:"+server.getAddress().getPort();
   var config=new PortalEventRelay.Config(List.of(java.net.URI.create(at+"/compose")),"jdbc:postgresql://db/portal","u",secret,null,java.net.URI.create(at+"/token"),
    List.of(new PortalEventRelay.Client("c","operations",secret)));
   var sink=notices().sink(java.net.http.HttpClient.newHttpClient(),config);var e=event("m18.thread.OPEN");
   sink.publish(e);sink.publish(e);assertEquals(1,kept.size());
   for(int status:List.of(403,409,503)){refuse[0]=status;assertThrows(PortalOutboxDispatcher.Waiting.class,()->sink.publish(event("m18.thread.OPEN")));}
  }finally{server.stop(0);}
 }
 private static void answer(com.sun.net.httpserver.HttpExchange x,int status,String body)throws java.io.IOException{
  byte[] b=body.getBytes();x.sendResponseHeaders(status,b.length);x.getResponseBody().write(b);x.close();
 }
}
