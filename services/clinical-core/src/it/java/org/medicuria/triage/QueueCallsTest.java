package org.medicuria.triage;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.safety.ContentJson;

/** Calling patients (V490) without a database: door rules, call outcomes, routes, the display body, the triage hook and the patient message relay. */
class QueueCallsTest {
 private static final UUID T=UUID.fromString("aaaaaaaa-0000-4000-8000-000000000001"),F=UUID.fromString("aaaaaaaa-0000-4000-8000-000000000002"),
  P=UUID.fromString("bbbbbbbb-0000-4000-8000-000000000003"),CALL=UUID.fromString("cccccccc-0000-4000-8000-000000000004"),POINT=UUID.fromString("dddddddd-0000-4000-8000-000000000005");
 private static final Instant NOW=Instant.parse("2026-12-09T08:00:00Z");

 @Test void doorIsTheAdministratorsTextTrimmedOrNothing(){
  assertEquals("3B",QueueCalls.door("  3B "));
  assertEquals("Room 4",QueueCalls.door("Room 4"));
  assertNull(QueueCalls.door(null));
  assertNull(QueueCalls.door("   "));
  assertThrows(IllegalArgumentException.class,()->QueueCalls.door("<b>3</b>"));
  assertThrows(IllegalArgumentException.class,()->QueueCalls.door("x".repeat(25)));
  assertThrows(IllegalArgumentException.class,()->QueueCalls.door("3\nB"));
 }

 @Test void aCallOnATicketCalledBeforeIsACallAgain(){
  assertEquals("CALLED",QueueCalls.outcome("CALL",false));
  assertEquals("RECALLED",QueueCalls.outcome("CALL",true));
  assertEquals("NO_ANSWER",QueueCalls.outcome("NO_ANSWER",true));
  assertNull(QueueCalls.outcome("START",false));
  assertNull(QueueCalls.outcome("COMPLETE",true));
 }

 @Test void triageCommandsThatCallBecomeCallRecords(){
  assertEquals("CALLED",TriageAuthenticatedCommandGateway.callOutcome("QUEUE_CALL"));
  assertEquals("RECALLED",TriageAuthenticatedCommandGateway.callOutcome("QUEUE_RECALL"));
  assertEquals("NO_ANSWER",TriageAuthenticatedCommandGateway.callOutcome("QUEUE_PATIENT_UNAVAILABLE"));
  assertNull(TriageAuthenticatedCommandGateway.callOutcome("QUEUE_RETURN"));
  assertNull(TriageAuthenticatedCommandGateway.callOutcome("ASSESSMENT_ATTEST"));
 }

 @Test void outboxPayloadCarriesReferencesOnly(){
  var call=new QueueCalls.Call(CALL,"CONSULTATION",UUID.randomUUID(),P,POINT,12,"3B","CALLED",UUID.randomUUID(),NOW);
  var p=QueueCalls.payload(call,30);
  assertEquals(Set.of("callId","patientId","stage","outcome","queueNumber","door","pointId","calledAt","shownMinutes"),p.keySet());assertEquals(30L,p.get("shownMinutes"));
  assertEquals(12L,p.get("queueNumber"));
  var none=QueueCalls.payload(new QueueCalls.Call(CALL,"TRIAGE",UUID.randomUUID(),P,null,null,null,"CALLED",UUID.randomUUID(),NOW),15);
  assertNull(none.get("queueNumber"));assertNull(none.get("door"));assertNull(none.get("pointId"));
 }

 @Test void routesAreTheFixedSetAndDoNotOverlapTheQueueHandler(){
  assertTrue(QueueCallHttpHandler.handles("/api/v1/triage/queue-calls/display/"+POINT));
  assertTrue(QueueCallHttpHandler.handles("/api/v1/triage/queue-calls/patients/"+P));
  assertTrue(QueueCallHttpHandler.handles("/api/v1/triage/queue-calls/subjects/"+CALL+"/history"));
  assertTrue(QueueCallHttpHandler.handles("/api/v1/triage/queue-calls/points"));
  assertTrue(QueueCallHttpHandler.handles("/api/v1/triage/queue-calls/points/"+POINT+"/door"));
  assertFalse(QueueCallHttpHandler.handles("/api/v1/triage/queue-calls/points/"+POINT));
  assertFalse(QueueCallHttpHandler.handles("/api/v1/triage/queue-calls/display/"+POINT.toString().toUpperCase()));
  assertFalse(QueueCallHttpHandler.handles("/api/v1/triage/queue-calls/display"));
  assertTrue(QueueCallHttpHandler.handles("/api/v1/triage/queue-calls/display-settings"));
  assertFalse(ConsultationHttpHandler.handles("/api/v1/triage/queue-calls/points"));
  assertFalse(QueueCallHttpHandler.handles("/api/v1/triage/consultation-queue"));
 }

 @Test void theDisplayBodyNamesNoPatientSubjectOrActor(){
  var d=new QueueCalls.Display(new QueueCalls.Point(POINT,"GP1","General","Générale","3B",true,4),
   List.of(new QueueCalls.Shown(CALL,12,"3B","CALLED","CONSULTATION",NOW)),List.of(13,14),2,List.of(11,10));
  String json=ConsultationHttpHandler.json(QueueCallHttpHandler.display(d));
  assertFalse(json.contains("patient"));assertFalse(json.contains("subject"));assertFalse(json.contains("calledBy"));assertFalse(json.contains("GP1"));
  assertTrue(json.contains("\"queueNumber\":12"));assertTrue(json.contains("\"door\":\"3B\""));assertTrue(json.contains("\"waiting\":[13,14]"));assertTrue(json.contains("\"earlier\":[11,10]"));
 }

 // ---- relay
 private static QueueCallRelay relay(Instant now,String... channels){
  return new QueueCallRelay((org.medicuria.safety.ServiceReader)(a,p)->Optional.empty(),List.of(channels),Clock.fixed(now,ZoneOffset.UTC));
 }
 private static ClinicalOutboxDispatcher.Event event(String type,Instant calledAt,Integer number,String door){
  var p=new LinkedHashMap<String,Object>();
  p.put("callId",CALL.toString());p.put("patientId",P.toString());p.put("stage","CONSULTATION");p.put("outcome","CALLED");
  p.put("queueNumber",number==null?null:number.longValue());p.put("door",door);p.put("pointId",POINT.toString());p.put("calledAt",calledAt.toString());
  return new ClinicalOutboxDispatcher.Event(T,F,UUID.fromString("eeeeeeee-0000-4000-8000-000000000006"),QueueCalls.AGGREGATE,CALL,1,type,1,CALL,ContentJson.canonical(p),1);
 }

 @Test void channelsAreSmsOrPushOnly(){
  assertEquals(List.of(),QueueCallRelay.channels(null));
  assertEquals(List.of(),QueueCallRelay.channels("  "));
  assertEquals(List.of("sms","push"),QueueCallRelay.channels("SMS, push,sms"));
  assertThrows(IllegalArgumentException.class,()->QueueCallRelay.channels("email"));
  assertThrows(IllegalArgumentException.class,()->new QueueCallRelay((org.medicuria.safety.ServiceReader)(a,p)->Optional.empty(),List.of(),Clock.systemUTC()));
 }

 @Test void withoutSettingsNothingIsClaimedAndTheReasonIsSaid(){
  var warnings=new ArrayList<String>();
  assertNull(QueueCallRelay.configured(Map.of(),()->{throw new AssertionError("no connection without settings");},UUID.randomUUID(),T,Clock.systemUTC(),warnings));
  assertTrue(warnings.get(0).contains(QueueCallRelay.PREFIX));
  warnings.clear();
  assertNull(QueueCallRelay.configured(Map.of(QueueCallRelay.PREFIX+"ORIGIN","https://ops.example.test"),()->{throw new AssertionError();},UUID.randomUUID(),T,Clock.systemUTC(),warnings));
  assertTrue(warnings.get(0).contains(QueueCallRelay.CHANNELS));
 }

 @Test void theMessageIsTheNumberAndTheDoorInBothLanguages(){
  assertEquals("Queue number 12, please go to door 3B. / Numéro 12, veuillez vous rendre à la porte 3B.",QueueCallRelay.text(12,"3B"));
  assertEquals("Please come forward. / Veuillez vous présenter.",QueueCallRelay.text(null,null));
  var requests=relay(NOW.plusSeconds(60),"sms","push").requests(event(QueueCalls.EVENT,NOW,12,"3B"));
  assertEquals(2,requests.size());
  @SuppressWarnings("unchecked") var fields=(Map<String,Object>)requests.get(0).get("fields");
  assertEquals("patient:"+P,fields.get("recipientRef"));
  assertEquals(QueueCallRelay.TEMPLATE,fields.get("templateRef"));
  assertEquals("sms",fields.get("channel"));
  assertFalse(String.valueOf(fields).toLowerCase(Locale.ROOT).contains("diagnos"));
  // One command id per event and channel, stable across retries.
  assertNotEquals(requests.get(0).get("commandId"),requests.get(1).get("commandId"));
  assertEquals(requests.get(0).get("commandId"),relay(NOW.plusSeconds(90),"sms","push").requests(event(QueueCalls.EVENT,NOW,12,"3B")).get(0).get("commandId"));
 }

 @Test void aStaleCallSendsNothingAndAnUnknownEventIsNeverMarkedDone(){
  assertEquals(List.of(),relay(NOW.plus(QueueCalls.SHOWN).plusSeconds(1),"sms").requests(event(QueueCalls.EVENT,NOW,12,"3B")));
  assertThrows(IllegalStateException.class,()->relay(NOW,"sms").requests(event("consultation.queue.other",NOW,12,"3B")));
 }

 /** The hospital's minutes travel with the call; an event written before the setting existed keeps the install default (the test above). */
 @Test void theHospitalsMinutesDecideWhenAMessageIsTooOld(){
  var c=new QueueCalls.Call(CALL,"CONSULTATION",UUID.randomUUID(),P,POINT,12,"3B","CALLED",UUID.randomUUID(),NOW);
  var e=new ClinicalOutboxDispatcher.Event(T,F,UUID.randomUUID(),QueueCalls.AGGREGATE,CALL,1,QueueCalls.EVENT,1,CALL,ContentJson.canonical(QueueCalls.payload(c,30)),1);
  assertEquals(1,relay(NOW.plus(Duration.ofMinutes(29)),"sms").requests(e).size());
  assertEquals(List.of(),relay(NOW.plus(Duration.ofMinutes(31)),"sms").requests(e));
  assertEquals((int)QueueCalls.SHOWN.toMinutes(),ArrivalOption.withDefaults(Map.of()).get("callShownMinutes"));
  for(int bad:new int[]{0,121})assertThrows(IllegalArgumentException.class,()->ArrivalOption.CALL_SHOWN_MINUTES.checked(bad));
 }

 @Test void m37OutageKeepsTheEventPending(){
  var r=relay(NOW,"sms");
  assertThrows(ClinicalOutboxDispatcher.Unavailable.class,()->r.publish(event(QueueCalls.EVENT,NOW,12,"3B")));
 }
}
