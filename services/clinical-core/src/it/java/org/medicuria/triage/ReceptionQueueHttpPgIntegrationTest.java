package org.medicuria.triage;

import org.medicuria.boot.ClinicalCoreApplication;
import org.medicuria.boot.ClinicalMvc;
import java.net.*;
import java.net.http.*;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.junit.jupiter.api.*;
import org.medicuria.facility.FacilityZone;
import org.medicuria.http.BearerAdmission;
import org.medicuria.safety.SafetyPgFixture;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Reception's "Today's queue" (drawing 4) over loopback HTTP -> bearer admission -> ReceptionQueueHttpHandler -> the restricted runtime role with
 * FORCE ROW LEVEL SECURITY. The desk holds consultation:arrival only: it reads number, point, state and call facts, never what triage recorded,
 * and its calls go through the one queue store (audit, call record and outbox event in the same transaction). Synthetic identities only.
 */
final class ReceptionQueueHttpPgIntegrationTest {
 private final SafetyPgFixture f=new SafetyPgFixture();
 private final UUID desk=UUID.randomUUID(),otherDesk=UUID.randomUUID(),noArrival=UUID.randomUUID();
 private ClinicalCoreApplication.Listening server;private final HttpClient client=HttpClient.newHttpClient();private URI base;
 private UUID patient,point,entry,arrival;
 private static final String COMPLAINT="Synthetic complaint text",PRIORITY="SYNTH_P1",Q="/api/v1/triage/reception-queue";
 private static String tok(String n){return "MEDICURIA_RQ_TEST_TOKEN_"+n+"_0123456789";}

 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue(SafetyPgFixture.enabled());
  f.base();
  patient=f.patient();
  Instant now=Instant.now().truncatedTo(ChronoUnit.MILLIS);
  // A clinician sets up the point and the ticket, with a complaint and a priority that the desk must never see.
  TrustedAccessContext staff=SafetyPgFixture.seeing(f.who(Set.of("triage:read","triage:receive","triage:queue","consultation:manage","consultation:arrival")),patient);
  var db=new ConsultationJdbc(f.scoped(staff));
  point=db.create(staff,UUID.randomUUID(),"GOPD","General outpatients","Consultations externes","",now).pointId();
  var arrivals=new ConsultationArrivals(f.scoped(staff));
  arrival=arrivals.record(staff,new ConsultationArrivals.NewArrival(UUID.randomUUID(),point,"GATE",patient,"Synthetic Patient",null,"en",List.of()),LocalDate.now(ZoneOffset.UTC),now).arrivalId();
  entry=db.enqueue(staff,new ConsultationJdbc.NewEntry(patient,point,"REGISTRATION",null,null,null,false,"PAID"),now).entryId();
  arrivals.admitted(staff,arrival,"QUEUED",entry,now);
  try(var c=SafetyPgFixture.admin()){SafetyPgFixture.exec(c,"UPDATE consultation_queue_entries SET reason_for_visit=?,priority_code=? WHERE entry_id=?",COMPLAINT,PRIORITY,entry);}

  Map<String,UUID> actors=Map.of(tok("DESK"),desk,tok("OTHER"),otherDesk,tok("NOARR"),noArrival);
  Map<UUID,Set<String>> caps=Map.of(desk,Set.of("consultation:arrival"),otherDesk,Set.of("consultation:arrival"),noArrival,Set.of("triage:intake"));
  var session=new TrustedSessionAdmission(t->{UUID a=actors.get(t);return a==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",a,f.tenant,a.equals(otherDesk)?f.fac2:f.fac,now.minusSeconds(60),now.plusSeconds(600),true,false));},
   id->Optional.of(new TrustedSessionAdmission.Privileges(caps.get(id.actor()),Set.of(),true,true)),"synthetic-issuer","medicuria-tests");
  // Served as production serves it: Spring Boot, the legacy servlet handing the path to Spring MVC, and the ported controller.
  var handler=new ReceptionQueueHttpHandler(new BearerAdmission(session),a->new ConsultationArrivals(f.scoped(a)),a->new QueueCalls(f.scoped(a)),a->new ConsultationJdbc(f.scoped(a)),FacilityZone.fixed(ZoneOffset.UTC)::today,Clock.systemUTC());
  server=ClinicalCoreApplication.serve(ClinicalCoreApplication.class,x->{throw new AssertionError("legacy router reached for "+x.getRequestURI());},
   new ClinicalMvc.Ported(ReceptionQueueHttpHandler::owns,List.of(handler),Map.of()),"127.0.0.1",0,4,0);
  base=URI.create("http://127.0.0.1:"+server.port());
 }
 @AfterEach void stop(){if(server!=null)server.close();}

 private HttpResponse<String> call(String method,String path,String token,String body)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(path)).header("Authorization","Bearer "+token);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());else b.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 private static String act(UUID command,String action,int revision,String reason){
  return "{\"commandId\":\""+command+"\",\"action\":\""+action+"\",\"expectedRevision\":"+revision+(reason==null?"":",\"reasonCode\":\""+reason+"\"")+"}";
 }

 @Test void theDeskReadsFrontDeskFieldsOnlyAndNeverAClinicalOne()throws Exception{
  var r=call("GET",Q,tok("DESK"),null);
  assertEquals(200,r.statusCode(),r.body());
  assertTrue(r.body().contains("\"entryId\":\""+entry+"\"")&&r.body().contains("\"arrivalId\":\""+arrival+"\"")&&r.body().contains("\"state\":\"WAITING\""),r.body());
  assertTrue(r.body().contains("\"queueNumber\":1")&&r.body().contains("\"paymentState\":\"PAID\"")&&r.body().contains("\"calledCount\":0"),r.body());
  // Never the complaint, the priority or any triage member, whatever the ticket holds.
  for(String clinical:List.of(COMPLAINT,PRIORITY,"reasonForVisit","priority","emergency","triageCaseId","encounterId","observation","vital"))
   assertFalse(r.body().contains(clinical),"clinical value in the desk's answer: "+clinical);
  // The patient id is withheld: the desk's scope does not cover the patient.
  assertTrue(r.body().contains("\"patientId\":null"),r.body());
 }

 @Test void callsAreRecordedOnceThroughTheQueueStoreAndAStaleRevisionIsRefused()throws Exception{
  UUID first=UUID.randomUUID();
  var called=call("POST",Q+"/"+entry,tok("DESK"),act(first,"CALL",1,null));
  assertEquals(200,called.statusCode(),called.body());
  assertTrue(called.body().contains("\"state\":\"CALLED\"")&&called.body().contains("\"revision\":2")&&called.body().contains("\"replay\":false"),called.body());
  // The same request after a lost reply: the first answer, nothing repeated.
  var again=call("POST",Q+"/"+entry,tok("DESK"),act(first,"CALL",1,null));
  assertEquals(200,again.statusCode());assertTrue(again.body().contains("\"replay\":true"),again.body());
  // Call next on a ticket already called is a state conflict; Call again is the recall.
  assertEquals(409,call("POST",Q+"/"+entry,tok("DESK"),act(UUID.randomUUID(),"CALL",2,null)).statusCode());
  assertEquals(200,call("POST",Q+"/"+entry,tok("DESK"),act(UUID.randomUUID(),"CALL_AGAIN",2,null)).statusCode());
  var stale=call("POST",Q+"/"+entry,tok("DESK"),act(UUID.randomUUID(),"NO_ANSWER",1,null));
  assertEquals(409,stale.statusCode());assertTrue(stale.body().contains("stale_revision"),stale.body());
  // Audit and call record in the same transaction as the ticket change: two calls, two audit rows, two outbox events.
  assertEquals(2,SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE subject_id=? AND action='queue.call' AND actor_id=?",entry,desk));
  assertEquals(2,SafetyPgFixture.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_type='consultation_call' AND event_type='consultation.queue.called' AND correlation_id=?",entry));
  var list=call("GET",Q,tok("DESK"),null);
  assertTrue(list.body().contains("\"calledCount\":2")&&list.body().contains("\"revision\":3"),list.body());
  // Gone in, then remove with a reason code (required, and only on REMOVE).
  assertEquals(200,call("POST",Q+"/"+entry,tok("DESK"),act(UUID.randomUUID(),"SENT_IN",3,null)).statusCode());
  assertEquals(400,call("POST",Q+"/"+entry,tok("DESK"),act(UUID.randomUUID(),"REMOVE",4,null)).statusCode());
  assertEquals(400,call("POST",Q+"/"+entry,tok("DESK"),act(UUID.randomUUID(),"CALL_AGAIN",4,"PATIENT_LEFT")).statusCode());
  var removed=call("POST",Q+"/"+entry,tok("DESK"),act(UUID.randomUUID(),"REMOVE",4,"PATIENT_LEFT"));
  assertEquals(200,removed.statusCode(),removed.body());assertTrue(removed.body().contains("\"state\":\"REMOVED\""));
  assertEquals("reception:PATIENT_LEFT",SafetyPgFixture.str("SELECT end_reason FROM consultation_queue_entries WHERE entry_id=?",entry));
 }

 @Test void anotherFacilityOrAnotherRoleIsRefused()throws Exception{
  // Another facility's desk sees none of this facility's tickets and cannot act on one: not found, nothing changed.
  var list=call("GET",Q,tok("OTHER"),null);
  assertEquals(200,list.statusCode());assertFalse(list.body().contains(entry.toString()),list.body());
  var r=call("POST",Q+"/"+entry,tok("OTHER"),act(UUID.randomUUID(),"CALL",1,null));
  assertEquals(404,r.statusCode(),r.body());assertTrue(r.body().contains("not_found"));
  // Without consultation:arrival (or consultation:manage) the desk queue is closed.
  assertEquals(403,call("GET",Q,tok("NOARR"),null).statusCode());
  assertEquals(403,call("POST",Q+"/"+entry,tok("NOARR"),act(UUID.randomUUID(),"CALL",1,null)).statusCode());
  assertEquals("WAITING",SafetyPgFixture.str("SELECT state FROM consultation_queue_entries WHERE entry_id=?",entry));
 }
}
