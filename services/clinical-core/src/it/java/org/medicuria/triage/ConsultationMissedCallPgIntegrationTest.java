package org.medicuria.triage;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.medicuria.http.BearerAdmission;
import org.medicuria.safety.SafetyPgFixture;
import org.medicuria.security.*;
import static org.junit.jupiter.api.Assertions.*;

/** Actual HTTP handler and restricted PostgreSQL repository; all identities, grants and patients are synthetic. */
final class ConsultationMissedCallPgIntegrationTest {
 private final SafetyPgFixture f=new SafetyPgFixture();
 private final HttpClient client=HttpClient.newHttpClient();
 private HttpServer server;
 private ExecutorService workers;
 private URI url;
 private ConsultationJdbc db;
 private UUID entry,point,patient,staffId;
 private final Instant arrival=Instant.now().minusSeconds(600).truncatedTo(java.time.temporal.ChronoUnit.MILLIS);
 private static final String STAFF="synthetic-clinician-0001",OTHER="synthetic-clinician-0002",UNSCOPED="synthetic-clinician-0003";
 private static final Set<String> CAPS=Set.of("triage:read","triage:receive");

 @BeforeEach void setup() throws Exception {
  Assumptions.assumeTrue(SafetyPgFixture.enabled());
  f.base();
  patient=f.patient();
  var staff=SafetyPgFixture.seeing(f.who(CAPS),patient);
  staffId=staff.actorId();
  var other=SafetyPgFixture.seeing(f.who(CAPS),patient);
  var unscoped=f.who(CAPS);
  Map<String,TrustedAccessContext> sessions=Map.of(STAFF,staff,OTHER,other,UNSCOPED,unscoped);
  var auth=new TrustedSessionAdmission(token->Optional.ofNullable(sessions.get(token)).map(a->new TrustedSessionAdmission.VerifiedIdentity(
    "synthetic","medicuria-test",a.actorId(),a.tenantId(),a.facilityId(),f.now.minusSeconds(30),f.now.plusSeconds(600),true,false)),
    id->sessions.values().stream().filter(a->a.actorId().equals(id.actor())).map(a->new TrustedSessionAdmission.Privileges(a.capabilities(),a.permittedPatientIds(),true,true)).findFirst(),
    "synthetic","medicuria-test");
  db=new ConsultationJdbc(f.scoped(staff));
  point=db.create(staff,UUID.randomUUID(),"ROOM","Consultation","Consultation","",arrival).pointId();
  db.assign(staff,point,new ConsultationJdbc.Staff(staff.actorId(),"DOCTOR","Synthetic clinician"),arrival);
  entry=db.enqueue(staff,new ConsultationJdbc.NewEntry(patient,point,"REGISTRATION",null,null,"P2",false,"PAID"),arrival).entryId();
  var handler=new ConsultationHttpHandler(new BearerAdmission(auth),a->new ConsultationJdbc(f.scoped(a)),
    (a,p,cap,t)->Optional.of(new TrustedClinicalAccessEvidence(a.tenantId(),a.facilityId(),a.actorId(),p,t.minusSeconds(30),t.plusSeconds(60),true,true,true,true,true,true,true,Set.of(cap))),
    (a,p)->assertEquals(patient,p),a->Optional.empty(),Clock.systemUTC());
  server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  workers=Executors.newFixedThreadPool(3);server.setExecutor(workers);
  server.createContext("/api/v1/triage/consultation-queue",handler);server.start();
  url=URI.create("http://127.0.0.1:"+server.getAddress().getPort()+"/api/v1/triage/consultation-queue/"+entry);
 }
 @AfterEach void stop(){if(server!=null)server.stop(0);if(workers!=null)workers.shutdownNow();}
 private HttpRequest request(String token,String action,int revision){
  String body="{\"action\":\""+action+"\",\"expectedRevision\":"+revision+"}";
  return HttpRequest.newBuilder(url).header("Authorization","Bearer "+token).header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString(body)).build();
 }
 private void check(String token,String action,int rev,int status,String marker)throws Exception{
  var r=client.send(request(token,action,rev),HttpResponse.BodyHandlers.ofString());
  assertEquals(status,r.statusCode(),r.body());assertTrue(r.body().contains(marker),r.body());
 }
 private List<String> history()throws SQLException{
  try(Connection c=SafetyPgFixture.admin();PreparedStatement s=c.prepareStatement(
    "SELECT action FROM consultation_audit WHERE subject_id=? AND patient_id=? ORDER BY occurred_at,audit_id")){
   s.setObject(1,entry);s.setObject(2,patient);try(ResultSet r=s.executeQuery()){List<String> out=new ArrayList<>();while(r.next())out.add(r.getString(1));return out;}
  }
 }

 @Test void unansweredCallKeepsTheSameTicketForRecallAndOnlyExplicitStartBeginsCare()throws Exception {
  check(STAFF,"CALL",1,200,"CALLED");var first=db.find(entry);
  assertNotNull(first.calledAt());assertNull(first.startedAt());
  check(STAFF,"NO_ANSWER",2,200,"WAITING");
  check(OTHER,"NO_ANSWER",3,403,"permission_denied");check(UNSCOPED,"NO_ANSWER",3,404,"not_found");
  check(STAFF,"NO_ANSWER",2,409,"stale_revision");check(STAFF,"NO_ANSWER",3,409,"state_conflict");
  var waiting=db.find(entry);
  assertEquals(arrival,waiting.queuedAt());assertEquals(first.calledAt(),waiting.calledAt());assertNull(waiting.startedAt());
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_queue_entries WHERE entry_id=? AND ended_at IS NULL AND end_reason IS NULL",entry));
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE subject_id=? AND patient_id=? AND actor_id=? AND action='queue.no_answer' AND occurred_at>=?",entry,patient,staffId,Timestamp.from(first.calledAt())));
  assertEquals(point,waiting.pointId());assertEquals(patient,waiting.patient());assertEquals("P2",waiting.priorityCode());
  assertEquals(entry,db.live(List.of(point)).getFirst().entryId());
  assertEquals(List.of("queue.added","queue.call","queue.no_answer"),history());
  check(STAFF,"CALL",3,200,"CALLED");var recalled=db.find(entry);
  assertTrue(recalled.calledAt().isAfter(first.calledAt()));assertEquals(arrival,recalled.queuedAt());assertNull(recalled.startedAt());
  check(STAFF,"START",4,200,"IN_CONSULTATION");check(STAFF,"NO_ANSWER",5,409,"state_conflict");
  assertNotNull(db.find(entry).startedAt());check(STAFF,"COMPLETE",5,200,"COMPLETED");
  check(STAFF,"NO_ANSWER",6,409,"state_conflict");
  assertTrue(db.live(List.of(point)).isEmpty());
  assertEquals(List.of("queue.added","queue.call","queue.no_answer","queue.call","queue.start","queue.complete"),history());
 }
 @Test void directWalkInCanStartWithoutCalling()throws Exception{
  check(STAFF,"NO_ANSWER",1,409,"state_conflict");check(STAFF,"START",1,200,"IN_CONSULTATION");
  assertNull(db.find(entry).calledAt());assertEquals(List.of("queue.added","queue.start"),history());
 }
 @Test void simultaneousMissedCallAndStartCannotBothCommit()throws Exception{
  check(STAFF,"CALL",1,200,"CALLED");
  var missed=client.sendAsync(request(STAFF,"NO_ANSWER",2),HttpResponse.BodyHandlers.ofString());
  var start=client.sendAsync(request(STAFF,"START",2),HttpResponse.BodyHandlers.ofString());
  var both=List.of(missed.join(),start.join());assertEquals(List.of(200,409),both.stream().map(HttpResponse::statusCode).sorted().toList());
  assertTrue(both.stream().filter(r->r.statusCode()==409).findFirst().orElseThrow().body().contains("stale_revision"));
  var row=db.find(entry);assertEquals(3,row.revision());assertEquals(3,history().size());
  if(missed.join().statusCode()==200){assertEquals("WAITING",row.state());assertNull(row.startedAt());}
  else{assertEquals("IN_CONSULTATION",row.state());assertNotNull(row.startedAt());}
 }
}
