package org.medicuria.triage;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.medicuria.http.BearerAdmission;
import org.medicuria.safety.SafetyPgFixture;
import org.medicuria.security.*;
import static org.junit.jupiter.api.Assertions.*;

/**
 * First delivery, queue rules (docs/engineering/first-delivery-triage-to-consultation.md, section 2): one live ticket per patient, a retried
 * queue action replays instead of refusing, only the receiving clinician starts a consultation, and the ticket carries the visit it opened.
 * Actual HTTP handler and restricted PostgreSQL role; all identities, grants and patients are synthetic.
 */
final class ConsultationOneTicketPgIntegrationTest {
 private final SafetyPgFixture f=new SafetyPgFixture();
 private final HttpClient client=HttpClient.newHttpClient();
 private HttpServer server;
 private ExecutorService workers;
 private String base;
 private ConsultationJdbc db;
 private UUID roomA,roomB,patient,doctorId;
 private TrustedAccessContext doctor,nurse;
 private final Instant arrival=Instant.now().minusSeconds(600).truncatedTo(java.time.temporal.ChronoUnit.MILLIS);
 private final List<UUID> opened=new CopyOnWriteArrayList<>();
 private static final String DOCTOR="synthetic-doctor-0001",NURSE="synthetic-nurse-0001",OTHER_DOCTOR="synthetic-doctor-0002",ELSEWHERE="synthetic-doctor-0003",CASHIER="synthetic-cashier-0001";

 @BeforeEach void setup() throws Exception {
  Assumptions.assumeTrue(SafetyPgFixture.enabled());
  f.base();
  patient=f.patient();
  doctor=SafetyPgFixture.seeing(f.who(Set.of("triage:read","triage:receive")),patient);
  doctorId=doctor.actorId();
  nurse=SafetyPgFixture.seeing(f.who(Set.of("triage:read","triage:queue","triage:handover")),patient);
  var otherDoctor=SafetyPgFixture.seeing(f.who(Set.of("triage:read","triage:receive")),patient);
  // The same job in another facility of the same hospital group, and a job with no clinical permission in this one.
  var elsewhere=SafetyPgFixture.seeing(f.who(f.tenant,f.fac2,Set.of("triage:read","triage:receive","triage:queue")),patient);
  var cashier=SafetyPgFixture.seeing(f.who(Set.of("facility:view")),patient);
  Map<String,TrustedAccessContext> sessions=Map.of(DOCTOR,doctor,NURSE,nurse,OTHER_DOCTOR,otherDoctor,ELSEWHERE,elsewhere,CASHIER,cashier);
  var auth=new TrustedSessionAdmission(token->Optional.ofNullable(sessions.get(token)).map(a->new TrustedSessionAdmission.VerifiedIdentity(
    "synthetic","medicuria-test",a.actorId(),a.tenantId(),a.facilityId(),f.now.minusSeconds(30),f.now.plusSeconds(600),true,false)),
    id->sessions.values().stream().filter(a->a.actorId().equals(id.actor())).map(a->new TrustedSessionAdmission.Privileges(a.capabilities(),a.permittedPatientIds(),true,true)).findFirst(),
    "synthetic","medicuria-test");
  db=new ConsultationJdbc(f.scoped(nurse));
  roomA=db.create(nurse,UUID.randomUUID(),"ROOM_A","Room A","Salle A","",arrival).pointId();
  roomB=db.create(nurse,UUID.randomUUID(),"ROOM_B","Room B","Salle B","",arrival).pointId();
  db.assign(nurse,roomA,new ConsultationJdbc.Staff(doctorId,"DOCTOR","Synthetic doctor"),arrival);
  db.assign(nurse,roomB,new ConsultationJdbc.Staff(otherDoctor.actorId(),"DOCTOR","Synthetic doctor two"),arrival);
  var handler=new ConsultationHttpHandler(new BearerAdmission(auth),a->new ConsultationJdbc(f.scoped(a)),
    (a,p,cap,t)->Optional.of(new TrustedClinicalAccessEvidence(a.tenantId(),a.facilityId(),a.actorId(),p,t.minusSeconds(30),t.plusSeconds(60),true,true,true,true,true,true,true,Set.of(cap))),
    (a,p)->assertEquals(patient,p),a->Optional.empty(),Clock.systemUTC())
    // The visit a started consultation opens. One visit per ticket, however often it is asked for.
    .opening((a,ticket,now)->{UUID visit=UUID.nameUUIDFromBytes(("synthetic-visit|"+ticket.entryId()).getBytes(java.nio.charset.StandardCharsets.UTF_8));opened.add(visit);return visit;});
  server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  workers=Executors.newFixedThreadPool(4);server.setExecutor(workers);
  server.createContext("/api/v1/triage/consultation-queue",handler);server.start();
  base="http://127.0.0.1:"+server.getAddress().getPort()+"/api/v1/triage/consultation-queue";
 }
 @AfterEach void stop(){if(server!=null)server.stop(0);if(workers!=null)workers.shutdownNow();}

 private HttpResponse<String> post(String token,String path,String body)throws Exception{
  return client.send(HttpRequest.newBuilder(URI.create(base+path)).header("Authorization","Bearer "+token).header("Content-Type","application/json")
    .POST(HttpRequest.BodyPublishers.ofString(body)).build(),HttpResponse.BodyHandlers.ofString());
 }
 private HttpResponse<String> get(String token,String query)throws Exception{
  return client.send(HttpRequest.newBuilder(URI.create(base+query)).header("Authorization","Bearer "+token).GET().build(),HttpResponse.BodyHandlers.ofString());
 }
 private HttpResponse<String> send(String token,UUID point,UUID triageCase)throws Exception{
  return post(token,"","{\"patientId\":\""+patient+"\",\"source\":\"TRIAGE\",\"pointId\":\""+point+"\""+(triageCase==null?"":",\"triageCaseId\":\""+triageCase+"\"")+"}");
 }
 private HttpResponse<String> act(String token,UUID entry,String action,int revision,UUID command)throws Exception{
  return post(token,"/"+entry,"{\"action\":\""+action+"\",\"expectedRevision\":"+revision+(command==null?"":",\"commandId\":\""+command+"\"")
    +(action.equals("REMOVE")?",\"reason\":\"left\"":"")+"}");
 }
 private static void expect(HttpResponse<String> r,int status,String... markers){
  assertEquals(status,r.statusCode(),r.body());
  for(String m:markers)assertTrue(r.body().contains(m),m+" not in "+r.body());
 }
 private static UUID entryId(HttpResponse<String> r){
  var m=java.util.regex.Pattern.compile("\"entryId\":\"([0-9a-f-]{36})\"").matcher(r.body());assertTrue(m.find(),r.body());return UUID.fromString(m.group(1));
 }
 private long live()throws Exception{
  return SafetyPgFixture.count("SELECT count(*) FROM consultation_queue_entries WHERE patient_id=? AND state IN ('WAITING','CALLED','IN_CONSULTATION')",patient);
 }

 @Test void aPatientHasOneLiveTicketAndSendingElsewhereMovesIt()throws Exception{
  var first=send(NURSE,roomA,null);expect(first,201,"\"created\":true","\"moved\":false");
  UUID ticketA=entryId(first);
  // The same request again (a retry after a lost reply) finds the ticket: no second one.
  var again=send(NURSE,roomA,null);expect(again,200,"\"created\":false","\"moved\":false");assertEquals(ticketA,entryId(again));
  assertEquals(1,live());
  // Another point: the ticket moves, keeping the time the patient started waiting.
  var moved=send(NURSE,roomB,null);expect(moved,200,"\"moved\":true","WAITING");
  UUID ticketB=entryId(moved);assertNotEquals(ticketA,ticketB);
  assertEquals(1,live());
  assertEquals("REMOVED",db.find(ticketA).state());
  assertEquals(roomB,db.find(ticketB).pointId());
  assertEquals(db.find(ticketA).queuedAt(),db.find(ticketB).queuedAt());
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_queue_entries WHERE entry_id=? AND end_reason='moved to another consultation point'",ticketA));
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE subject_id=? AND action='queue.moved'",ticketB));
  // The doctor of room A no longer lists the patient; the doctor of room B does, once.
  assertFalse(get(DOCTOR,"").body().contains(patient.toString()));
  var roomBList=get(OTHER_DOCTOR,"").body();
  assertEquals(1,roomBList.split(java.util.regex.Pattern.quote("\"patientId\":\""+patient+"\""),-1).length-1,roomBList);
 }

 @Test void theDatabaseItselfRefusesASecondLiveTicket()throws Exception{
  UUID ticket=entryId(send(NURSE,roomA,null));
  assertNotNull(ticket);
  var refused=assertThrows(java.sql.SQLException.class,()->{
   try(var c=SafetyPgFixture.admin()){
    SafetyPgFixture.exec(c,"INSERT INTO consultation_queue_entries (tenant_id,facility_id,entry_id,patient_id,point_id,source,queued_at,created_by,updated_by,updated_at) VALUES (?,?,?,?,?,'TRIAGE',now(),?,?,now())",
     f.tenant,f.fac,UUID.randomUUID(),patient,roomB,nurse.actorId(),nurse.actorId());
   }
  });
  assertEquals("23505",refused.getSQLState());
 }

 @Test void aPatientInConsultationIsNotMovedAndAFinishedVisitIsNotQueuedAgain()throws Exception{
  UUID triageCase=UUID.randomUUID();
  UUID ticket=entryId(send(NURSE,roomA,triageCase));
  expect(act(DOCTOR,ticket,"START",1,null),200,"IN_CONSULTATION");
  expect(send(NURSE,roomB,triageCase),409,"in_consultation");
  assertEquals(roomA,db.find(ticket).pointId());assertEquals(1,live());
  expect(act(DOCTOR,ticket,"COMPLETE",2,null),200,"COMPLETED");
  // The same triage case was seen: it is not sent to a doctor a second time, at this point or another.
  expect(send(NURSE,roomA,triageCase),409,"already_consulted");
  expect(send(NURSE,roomB,triageCase),409,"already_consulted");
  assertEquals(0,live());
  // A new visit (another triage case) is a new ticket.
  expect(send(NURSE,roomA,UUID.randomUUID()),201,"\"created\":true");
 }

 @Test void startOpensOneVisitAndARetryAfterALostReplyReplaysTheFirstAnswer()throws Exception{
  UUID ticket=entryId(send(NURSE,roomA,null));
  UUID command=UUID.randomUUID();
  var started=act(DOCTOR,ticket,"START",1,command);
  expect(started,200,"IN_CONSULTATION","\"revision\":2","\"replay\":false");
  UUID visit=UUID.nameUUIDFromBytes(("synthetic-visit|"+ticket).getBytes(java.nio.charset.StandardCharsets.UTF_8));
  assertTrue(started.body().contains("\"encounterId\":\""+visit+"\""),started.body());
  assertEquals(visit,db.find(ticket).encounterId());
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_queue_entries WHERE entry_id=? AND started_by=?",ticket,doctorId));
  // The reply was lost: the screen sends the identical request again.
  var retried=act(DOCTOR,ticket,"START",1,command);
  expect(retried,200,"IN_CONSULTATION","\"revision\":2","\"replay\":true","\"encounterId\":\""+visit+"\"");
  assertEquals(2,db.find(ticket).revision());
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE subject_id=? AND action='queue.start'",ticket));
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_queue_commands WHERE command_id=?",command));
  assertEquals(1,live());
  // The same command id for a different request is a client fault, never a replay.
  expect(act(DOCTOR,ticket,"COMPLETE",2,command),409,"command_id_reused");
  assertEquals("IN_CONSULTATION",db.find(ticket).state());
  // Without a command id the behaviour is unchanged: a stale revision is refused.
  expect(act(DOCTOR,ticket,"START",1,null),409,"stale_revision");
  // The doctor's own patient in consultation is found again from the server, with the visit, after a reload.
  var mine=get(DOCTOR,"?scope=mine-in-consultation");
  expect(mine,200,"\"entryId\":\""+ticket+"\"","\"encounterId\":\""+visit+"\"","\"startedBy\":\""+doctorId+"\"","IN_CONSULTATION");
  expect(get(OTHER_DOCTOR,"?scope=mine-in-consultation"),200,"\"entries\":[]");
 }

 @Test void twoIdenticalStartsAtTheSameMomentCommitOnce()throws Exception{
  UUID ticket=entryId(send(NURSE,roomA,null));
  UUID command=UUID.randomUUID();
  String body="{\"action\":\"START\",\"expectedRevision\":1,\"commandId\":\""+command+"\"}";
  var request=HttpRequest.newBuilder(URI.create(base+"/"+ticket)).header("Authorization","Bearer "+DOCTOR).header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString(body)).build();
  var one=client.sendAsync(request,HttpResponse.BodyHandlers.ofString());
  var two=client.sendAsync(request,HttpResponse.BodyHandlers.ofString());
  for(var r:List.of(one.join(),two.join()))expect(r,200,"IN_CONSULTATION","\"revision\":2");
  assertEquals(1,List.of(one.join(),two.join()).stream().filter(r->r.body().contains("\"replay\":true")).count());
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE subject_id=? AND action='queue.start'",ticket));
  assertEquals(2,db.find(ticket).revision());
 }

 @Test void onlyTheReceivingClinicianOfThePointStartsAndCompletes()throws Exception{
  UUID ticket=entryId(send(NURSE,roomA,null));
  // The nurse runs the waiting room: call, record no answer, remove. Starting the consultation is the clinician's act.
  expect(act(NURSE,ticket,"CALL",1,null),200,"CALLED");
  expect(act(NURSE,ticket,"START",2,null),403,"permission_denied");
  // A clinician of another point, the same job in another facility, and a job with no clinical permission.
  expect(act(OTHER_DOCTOR,ticket,"START",2,null),403,"permission_denied");
  expect(act(ELSEWHERE,ticket,"START",2,null),404,"not_found");
  expect(act(CASHIER,ticket,"CALL",2,null),403,"permission_denied");
  expect(send(CASHIER,roomA,null),403,"permission_denied");
  expect(send(DOCTOR,roomA,null),403,"permission_denied");
  expect(get(CASHIER,""),403,"permission_denied");
  // Another facility lists nothing of this one and cannot ask for its point.
  var foreign=get(ELSEWHERE,"");expect(foreign,200,"\"entries\":[]");assertFalse(foreign.body().contains(patient.toString()));
  expect(get(ELSEWHERE,"?pointId="+roomA),404,"not_found");
  // A clinician asking for a point that is not theirs.
  expect(get(DOCTOR,"?pointId="+roomB),403,"permission_denied");
  assertEquals("CALLED",db.find(ticket).state());assertTrue(opened.isEmpty());
  expect(act(DOCTOR,ticket,"START",2,null),200,"IN_CONSULTATION");
  expect(act(NURSE,ticket,"COMPLETE",3,null),403,"permission_denied");
  expect(act(DOCTOR,ticket,"COMPLETE",3,null),200,"COMPLETED");
 }
}
