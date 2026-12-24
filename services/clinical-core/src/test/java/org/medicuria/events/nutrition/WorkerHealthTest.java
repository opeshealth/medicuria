package org.medicuria.events.nutrition;

import static org.junit.jupiter.api.Assertions.*;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.*;
import org.junit.jupiter.api.Test;

/** A worker that hangs must look different from one that has nothing to do. */
class WorkerHealthTest{
 private Instant now=Instant.parse("2027-01-04T08:00:00Z");
 private final Clock clock=new Clock(){
  @Override public ZoneId getZone(){return ZoneOffset.UTC;}
  @Override public Clock withZone(ZoneId z){return this;}
  @Override public Instant instant(){return now;}
 };
 private static int ask(WorkerHealth h)throws Exception{
  try(var http=HttpClient.newHttpClient()){return http.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+h.port()+"/health")).build(),HttpResponse.BodyHandlers.discarding()).statusCode();}
 }
 @Test void aWorkerThatFinishesItsRoundsAnswersAndOneThatHangsDoesNot()throws Exception{
  try(var h=new WorkerHealth(clock,0)){
   assertEquals(200,ask(h),"it has just started");
   now=now.plus(WorkerHealth.HUNG).plusSeconds(1);
   assertEquals(503,ask(h));
   h.moved(Duration.ZERO);
   assertEquals(200,ask(h),"the next finished round makes it good again");
  }
 }
 @Test void aLongWaitThatWasPlannedIsNoFault()throws Exception{
  try(var h=new WorkerHealth(clock,-1)){
   h.moved(Duration.ofHours(1));now=now.plus(Duration.ofMinutes(70));
   assertTrue(h.alive());
   now=now.plus(Duration.ofMinutes(6));
   assertFalse(h.alive());
  }
 }
 @Test void withoutAPortNothingListensAndAWrongOneIsRefused()throws Exception{
  try(var h=WorkerHealth.start(null)){assertEquals(-1,h.port());}
  assertThrows(IllegalStateException.class,()->WorkerHealth.start("99999"));
  assertThrows(IllegalStateException.class,()->WorkerHealth.start("health"));
 }
}
