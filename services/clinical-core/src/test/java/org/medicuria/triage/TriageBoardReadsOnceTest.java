package org.medicuria.triage;

import com.sun.net.httpserver.HttpServer;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;
import org.junit.jupiter.api.*;
import org.medicuria.http.BearerAdmission;
import org.medicuria.security.*;
import static org.junit.jupiter.api.Assertions.*;

/** The lists of one triage board come from one read of the open cases: no list asks the consent service and the database again for every patient. */
class TriageBoardReadsOnceTest {
 private static final Instant NOW=Instant.parse("2026-12-25T09:00:00Z");
 private static final UUID T=UUID.randomUUID(),F=UUID.randomUUID(),NURSE=UUID.randomUUID(),OTHER=UUID.randomUUID(),ARRIVED=UUID.randomUUID(),SIGNED=UUID.randomUUID(),CLOSED_FILE=UUID.randomUUID();
 private static final List<String> OPEN=List.of("FACILITY_QUEUE","PENDING_HANDOVERS","MANUAL_ESCALATIONS","PENDING_REASSESSMENTS","SAFETY_HOLDS","AWAITING_PRIORITY","AWAITING_ASSIGNMENT","CONSULTATION_WAITING");
 private final AtomicInteger loads=new AtomicInteger(),consents=new AtomicInteger(),standings=new AtomicInteger(),lookups=new AtomicInteger();
 private final HttpClient client=HttpClient.newHttpClient();
 private HttpServer server;
 private volatile long slowMillis;
 /** The consent service gives no answer about the patient of CLOSED_FILE, instead of refusing. */
 private volatile boolean silent;

 private static TriageCase of(UUID patient,TriageCase.Stage stage,Instant arrived){
  return new TriageCase(UUID.randomUUID(),T,F,patient,null,UUID.randomUUID(),null,stage,1,null,null,null,false,false,true,arrived,null,Map.of(),Map.of(),List.of());
 }
 @BeforeEach void start()throws Exception{
  var store=new TriageFakeAtomicStore();
  for(var c:List.of(of(ARRIVED,TriageCase.Stage.WAITING,NOW.minusSeconds(900)),of(SIGNED,TriageCase.Stage.PRIORITIZED,NOW.minusSeconds(1800)),of(CLOSED_FILE,TriageCase.Stage.WAITING,NOW.minusSeconds(600))))store.seed(c);
  TriagePersistencePort counted=new TriagePersistencePort(){
   @Override public <R> R transaction(Function<Unit,R> work){loads.incrementAndGet();if(slowMillis>0)pause(slowMillis);return store.transaction(work);}
  };
  BearerAdmission bearer=new BearerAdmission(new TrustedSessionAdmission(
   token->Optional.of(new TrustedSessionAdmission.VerifiedIdentity("issuer","audience",token.startsWith("nurse")?NURSE:OTHER,T,F,NOW.minusSeconds(60),NOW.plusSeconds(900),true,false)),
   id->Optional.of(new TrustedSessionAdmission.Privileges(Set.of("triage:read"),Set.of(ARRIVED,SIGNED,CLOSED_FILE),true,true)),"issuer","audience"));
  var handler=new TriageFacilityQueueHttpHandler(bearer,new org.medicuria.longitudinal.LongitudinalHttpHandler.ClinicalEvidenceSource(){
   @Override public ClinicalEvidenceAnswer ask(TrustedAccessContext a,UUID patient,String capability,Instant at){
    var proof=resolve(a,patient,capability,at);
    return proof.isPresent()?ClinicalEvidenceAnswer.granted(proof.get()):silent?ClinicalEvidenceAnswer.UNANSWERED:ClinicalEvidenceAnswer.REFUSED;
   }
   @Override public Optional<TrustedClinicalAccessEvidence> resolve(TrustedAccessContext a,UUID patient,String capability,Instant at){
    consents.incrementAndGet();
    return patient.equals(CLOSED_FILE)?Optional.empty():Optional.of(new TrustedClinicalAccessEvidence(T,F,a.actorId(),patient,at.minusSeconds(60),at.plusSeconds(600),true,true,true,true,true,true,true,a.capabilities()));
   }},(tenant,facility,patients,limit,onlyOpen)->{
    lookups.incrementAndGet();Map<UUID,List<UUID>> out=new LinkedHashMap<>();
    store.cases.values().forEach(c->out.put(c.patient(),List.of(c.id())));return out;
   },new TriageAuthenticatedReadGateway(counted),Clock.fixed(NOW,ZoneOffset.UTC))
   .reportingStandings((a,patient,caseId)->{standings.incrementAndGet();return new TriageReadHttpHandler.Handoff("NONE",null,null,null);});
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  server.setExecutor(java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor());server.createContext("/",handler);server.start();
 }
 @AfterEach void stop(){server.stop(0);}
 private static void pause(long ms){try{Thread.sleep(ms);}catch(InterruptedException e){Thread.currentThread().interrupt();}}
 private HttpRequest ask(String who,String view){
  return HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+server.getAddress().getPort()+"/api/v1/triage/facility-queue?view="+view)).header("Authorization","Bearer "+who+"-0123456789abcdef").build();
 }
 private String body(String who,String view)throws Exception{
  var r=client.send(ask(who,view),HttpResponse.BodyHandlers.ofString());assertEquals(200,r.statusCode(),r.body());return r.body();
 }

 @Test void allListsOfABoardAskedTogetherReadEachCaseOnce()throws Exception{
  var answers=OPEN.stream().map(v->client.sendAsync(ask("nurse",v),HttpResponse.BodyHandlers.ofString())).toList();
  for(var a:answers)assertEquals(200,a.get().statusCode());
  assertEquals(1,lookups.get(),"one search for the open cases");
  assertEquals(3,consents.get(),"one consent answer for each patient");
  assertEquals(2,loads.get(),"each case read once, and never the one whose patient is not disclosed");
 }
 @Test void everyListStillHoldsOnlyItsOwnPatients()throws Exception{
  String queue=body("nurse","FACILITY_QUEUE"),toSend=body("nurse","AWAITING_ASSIGNMENT");
  assertTrue(queue.contains(ARRIVED.toString())&&!queue.contains(SIGNED.toString()),queue);
  assertTrue(toSend.contains(SIGNED.toString())&&!toSend.contains(ARRIVED.toString())&&toSend.contains("\"standing\":{"),toSend);
  assertTrue(body("nurse","SAFETY_HOLDS").contains("\"items\":[]"));
  for(String v:OPEN)assertFalse(body("nurse",v).contains(CLOSED_FILE.toString()),"without evidence the patient is never disclosed: "+v);
 }
 @Test void aPatientNobodyCouldCheckIsCountedAndNeverNamed()throws Exception{
  silent=true;
  for(String v:OPEN){String b=body("nurse",v);assertTrue(b.contains("\"consentUnanswered\":1"),v+": "+b);assertFalse(b.contains(CLOSED_FILE.toString()),"only the number is told: "+v);}
 }
 @Test void aRefusedPatientIsNotSpokenOf()throws Exception{
  for(String v:OPEN)assertFalse(body("nurse",v).contains("consentUnanswered"),"a refusal is never revealed: "+v);
 }
 @Test void whereASignedPatientStandsIsReadForEveryRequest()throws Exception{
  body("nurse","AWAITING_ASSIGNMENT");body("nurse","AWAITING_ASSIGNMENT");
  assertEquals(2,standings.get(),"a ticket moves without a write to the case");
 }
 @Test void aReadIsKeptForOnePersonOnly()throws Exception{
  body("nurse","FACILITY_QUEUE");body("nurse","FACILITY_QUEUE");assertEquals(2,loads.get());
  body("doctor","FACILITY_QUEUE");assertEquals(4,loads.get(),"another person's read is their own");
 }
 @Test void aSlowReadStillServesTheRequestsThatWaitedForIt()throws Exception{
  slowMillis=5_300;
  var answers=List.of("FACILITY_QUEUE","PENDING_HANDOVERS","SAFETY_HOLDS").stream().map(v->client.sendAsync(ask("nurse",v),HttpResponse.BodyHandlers.ofString())).toList();
  for(var a:answers)assertEquals(200,a.get().statusCode());
  assertEquals(2,loads.get(),"the seconds a read is kept count from its end");
 }
}
