package org.medicuria.triage;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;
import org.junit.jupiter.api.*;
import org.medicuria.http.BearerAdmission;
import org.medicuria.safety.SafetyPgFixture;
import org.medicuria.security.*;
import static org.junit.jupiter.api.Assertions.*;

/**
 * GET /api/v1/triage/consultation-queue/encounter/{encounterId}/triage: the triage read for a visit opened from a list.
 * Actual HTTP handler and restricted PostgreSQL repository; identities, grants, patients and visits are synthetic.
 * It must refuse exactly as the read by queue entry does, and never disclose that a visit has triage to a caller outside scope.
 */
final class ConsultationEncounterTriagePgIntegrationTest {
 private final SafetyPgFixture f=new SafetyPgFixture();
 private final HttpClient client=HttpClient.newHttpClient();
 private final AtomicInteger caseLoads=new AtomicInteger();
 private HttpServer server;
 private ExecutorService workers;
 private String base;
 private UUID patient,encounter,untriagedVisit,entry;
 private final Instant arrival=Instant.now().minusSeconds(600).truncatedTo(java.time.temporal.ChronoUnit.MILLIS);
 private static final String STAFF="synthetic-clinician-0001",OUTSIDE_POINT="synthetic-clinician-0002",UNSCOPED="synthetic-clinician-0003",NO_READ="synthetic-clinician-0004";

 @BeforeEach void setup() throws Exception {
  Assumptions.assumeTrue(SafetyPgFixture.enabled());
  f.base();
  patient=f.patient();encounter=UUID.randomUUID();untriagedVisit=UUID.randomUUID();
  var staff=SafetyPgFixture.seeing(f.who(Set.of("triage:read","triage:receive")),patient);
  var outsidePoint=SafetyPgFixture.seeing(f.who(Set.of("triage:read")),patient);
  var unscoped=f.who(Set.of("triage:read","triage:queue"));
  var noRead=SafetyPgFixture.seeing(f.who(Set.of("triage:receive")),patient);
  Map<String,TrustedAccessContext> sessions=Map.of(STAFF,staff,OUTSIDE_POINT,outsidePoint,UNSCOPED,unscoped,NO_READ,noRead);
  var auth=new TrustedSessionAdmission(token->Optional.ofNullable(sessions.get(token)).map(a->new TrustedSessionAdmission.VerifiedIdentity(
    "synthetic","medicuria-test",a.actorId(),a.tenantId(),a.facilityId(),f.now.minusSeconds(30),f.now.plusSeconds(600),true,false)),
    id->sessions.values().stream().filter(a->a.actorId().equals(id.actor())).map(a->new TrustedSessionAdmission.Privileges(a.capabilities(),a.permittedPatientIds(),true,true)).findFirst(),
    "synthetic","medicuria-test");
  var db=new ConsultationJdbc(f.scoped(staff));
  var point=db.create(staff,UUID.randomUUID(),"ROOM","Consultation","Consultation","",arrival).pointId();
  db.assign(staff,point,new ConsultationJdbc.Staff(staff.actorId(),"DOCTOR","Synthetic clinician"),arrival);
  // A triaged ticket for the visit, and a ticket of another visit without a triage case.
  entry=db.enqueue(staff,new ConsultationJdbc.NewEntry(patient,point,"TRIAGE",UUID.randomUUID(),encounter,"P2",false,"PAID"),arrival).entryId();
  var second=f.patient();
  db.enqueue(SafetyPgFixture.seeing(staff,second),new ConsultationJdbc.NewEntry(second,point,"REGISTRATION",null,untriagedVisit,null,false,"PAID"),arrival);
  // The triage case store answers "no such case": this test covers the visit lookup and the refusals, not the case codec (TriagePgIntegrationTest).
  TriagePersistencePort cases=new TriagePersistencePort(){public <T> T transaction(Function<Unit,T> work){caseLoads.incrementAndGet();return null;}};
  var handler=new ConsultationHttpHandler(new BearerAdmission(auth),a->new ConsultationJdbc(f.scoped(a)),
    (a,p,cap,t)->Optional.of(new TrustedClinicalAccessEvidence(a.tenantId(),a.facilityId(),a.actorId(),p,t.minusSeconds(30),t.plusSeconds(60),true,true,true,true,true,true,true,Set.of(cap))),
    (a,p)->{},a->Optional.empty(),Clock.systemUTC()).reading(cases);
  server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  workers=Executors.newFixedThreadPool(2);server.setExecutor(workers);
  server.createContext("/api/v1/triage/consultation-queue",handler);server.start();
  base="http://127.0.0.1:"+server.getAddress().getPort()+"/api/v1/triage/consultation-queue/encounter/";
 }
 @AfterEach void stop(){if(server!=null)server.stop(0);if(workers!=null)workers.shutdownNow();}

 private HttpResponse<String> get(String token,String path)throws Exception{
  return client.send(HttpRequest.newBuilder(URI.create(base+path)).header("Authorization","Bearer "+token).GET().build(),HttpResponse.BodyHandlers.ofString());
 }
 private void expect(HttpResponse<String> r,int status,String code){assertEquals(status,r.statusCode(),r.body());assertTrue(r.body().contains(code),r.body());}
 private long viewed()throws Exception{return SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE subject_id=? AND action='queue.triage_viewed'",entry);}

 @Test void aVisitWithoutTriageIsNotFound()throws Exception{
  expect(get(STAFF,untriagedVisit+"/triage"),404,"not_found");
  expect(get(STAFF,UUID.randomUUID()+"/triage"),404,"not_found");
  assertEquals(0,caseLoads.get());
 }
 @Test void theSameChecksAsTheReadByQueueEntry()throws Exception{
  expect(get(NO_READ,encounter+"/triage"),403,"permission_denied");
  expect(get(OUTSIDE_POINT,encounter+"/triage"),403,"permission_denied");
  expect(get(UNSCOPED,encounter+"/triage"),404,"not_found");
  assertEquals(0,caseLoads.get(),"no triage case is read for a refused caller");
  assertEquals(0,viewed(),"a refusal is not recorded as a view");
 }
 @Test void aScopedCallerReachesTheVisitsTriageCase()throws Exception{
  // The store has no such case, so the answer is not_found, but only after the visit's triaged entry passed every check.
  expect(get(STAFF,encounter+"/triage"),404,"not_found");
  assertEquals(1,caseLoads.get());
 }
 @Test void readOnlyWithoutQuery()throws Exception{
  expect(get(STAFF,encounter+"/triage?x=1"),400,"invalid_request");
  var post=client.send(HttpRequest.newBuilder(URI.create(base+encounter+"/triage")).header("Authorization","Bearer "+STAFF).header("Content-Type","application/json")
    .POST(HttpRequest.BodyPublishers.ofString("{}")).build(),HttpResponse.BodyHandlers.ofString());
  expect(post,405,"method_not_allowed");
  expect(get(STAFF,encounter.toString().toUpperCase()+"/triage"),404,"not_found");
 }
}
