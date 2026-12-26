package org.medicuria.triage;

import java.net.*;
import java.net.http.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.medicuria.http.BearerAdmission;
import org.medicuria.parity.ClinicalTestServer;
import org.medicuria.safety.SafetyPgFixture;
import org.medicuria.security.*;
import static org.junit.jupiter.api.Assertions.*;

/**
 * First delivery, queue rules (docs/engineering/first-delivery-triage-to-consultation.md, section 2): one live ticket per patient, a retried
 * queue action replays instead of refusing, only the receiving clinician starts a consultation, and the ticket carries the visit it opened.
 * Staff move a ticket by sending the patient elsewhere; the patient's own check-in never does, a finished triage case is never sent again and
 * a consultation that has started is never rewritten.
 * Actual HTTP handler and restricted PostgreSQL role; all identities, grants and patients are synthetic.
 */
final class ConsultationOneTicketPgIntegrationTest {
 private final SafetyPgFixture f=new SafetyPgFixture();
 private final HttpClient client=HttpClient.newHttpClient();
 private ClinicalTestServer server;
 private String base;
 private ConsultationJdbc db;
 private UUID roomA,roomB,patient,doctorId,otherDoctorId;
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
  otherDoctorId=otherDoctor.actorId();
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
  // On the service's own web server (Spring Boot host).
  server=ClinicalTestServer.start("/api/v1/triage/consultation-queue",handler);
  base=server.baseUrl()+"/api/v1/triage/consultation-queue";
 }
 @AfterEach void stop(){if(server!=null)server.close();}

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
 /** The patient's own check-in at a door (QR scan or self check-in), as the check-in endpoint hands it to the queue. */
 private HttpResponse<String> scan(String token,UUID point)throws Exception{
  return post(token,"","{\"patientId\":\""+patient+"\",\"source\":\"SCAN\",\"pointId\":\""+point+"\"}");
 }
 private static String at(UUID point){return "\"pointId\":\""+point+"\"";}
 /** Another patient of room A whose consultation this doctor has started. */
 private UUID startAnother(ConsultationJdbc asDoctor)throws Exception{
  UUID entry=db.enqueue(nurse,new ConsultationJdbc.NewEntry(f.patient(),roomA,"REGISTRATION",null,null,null,false,null),Instant.now()).entryId();
  asDoctor.act(doctor,entry,"START",1,null,Instant.now());
  return entry;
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
  var first=send(NURSE,roomA,null);expect(first,201,"\"created\":true","\"moved\":false",at(roomA));
  UUID ticketA=entryId(first);
  // The same request again (a retry after a lost reply) finds the ticket: no second one.
  var again=send(NURSE,roomA,null);expect(again,200,"\"created\":false","\"moved\":false",at(roomA));assertEquals(ticketA,entryId(again));
  assertEquals(1,live());
  // Another point: the ticket moves, keeping the time the patient started waiting.
  var moved=send(NURSE,roomB,null);expect(moved,200,"\"moved\":true","WAITING",at(roomB));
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

 // ---- Moving a ticket

 @Test void thePatientsOwnCheckInAtAnotherDoorDoesNotMoveTheTicketStaffPlaced()throws Exception{
  UUID ticket=entryId(send(NURSE,roomA,null));
  // Not created, not moved: the existing ticket, and the point the patient is expected at.
  expect(scan(NURSE,roomB),200,"\"entryId\":\""+ticket+"\"","\"created\":false","\"moved\":false","\"state\":\"WAITING\"",at(roomA));
  assertEquals(1,live());
  var after=db.find(ticket);
  assertEquals(roomA,after.pointId());
  assertEquals("WAITING",after.state());
  assertEquals(1,after.revision(),"the ticket was not touched");
  assertEquals(0,SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE patient_id=? AND action IN ('queue.moved','queue.remove','queue.refreshed')",patient));
  // Called meanwhile: the scan still changes nothing, and reports the state.
  expect(act(NURSE,ticket,"CALL",1,null),200,"CALLED");
  expect(scan(NURSE,roomB),200,"\"entryId\":\""+ticket+"\"","\"moved\":false","\"state\":\"CALLED\"",at(roomA));
  assertEquals(2,db.find(ticket).revision());
  // A scan at the door of the point the patient is at finds the ticket, as before.
  expect(scan(NURSE,roomA),200,"\"entryId\":\""+ticket+"\"","\"created\":false","\"moved\":false",at(roomA));
  // Staff sending by hand still moves the patient.
  expect(send(NURSE,roomB,null),200,"\"moved\":true",at(roomB));
  assertEquals("REMOVED",db.find(ticket).state());
  assertEquals(1,live());
 }

 @Test void aTriageCaseADoctorFinishedIsNotSentAgainByMovingOrRefreshingALiveTicket()throws Exception{
  UUID seen=UUID.randomUUID(),next=UUID.randomUUID();
  UUID done=entryId(send(NURSE,roomA,seen));
  expect(act(DOCTOR,done,"START",1,null),200,"IN_CONSULTATION");
  expect(act(DOCTOR,done,"COMPLETE",2,null),200,"COMPLETED");
  // A new visit waits at room A.
  UUID ticket=entryId(send(NURSE,roomA,next));
  // Sent to another point, the finished case would move the new visit's ticket; sent to the same point it would rewrite it. Both are refused.
  expect(send(NURSE,roomB,seen),409,"already_consulted");
  expect(send(NURSE,roomA,seen),409,"already_consulted");
  var after=db.find(ticket);
  assertEquals("WAITING",after.state());
  assertEquals(roomA,after.pointId());
  assertEquals(next,after.triageCaseId());
  assertEquals(1,after.revision(),"the ticket was not touched");
  assertEquals(1,live());
  assertEquals(0,SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE patient_id=? AND action IN ('queue.moved','queue.refreshed')",patient));
 }

 @Test void aConsultationThatHasStartedIsNotRewrittenByALaterRequestForTheSamePoint()throws Exception{
  UUID visit=UUID.randomUUID(),other=UUID.randomUUID();
  UUID ticket=entryId(send(NURSE,roomA,visit));
  expect(act(DOCTOR,ticket,"START",1,null),200,"IN_CONSULTATION");
  var before=db.find(ticket);
  assertNotNull(before.encounterId());
  // The same point again, naming another triage case and another visit: the ticket is answered as it is.
  var again=post(NURSE,"","{\"patientId\":\""+patient+"\",\"source\":\"TRIAGE\",\"pointId\":\""+roomA+"\",\"triageCaseId\":\""+other+"\",\"encounterId\":\""+UUID.randomUUID()+"\"}");
  expect(again,200,"\"entryId\":\""+ticket+"\"","\"created\":false","\"moved\":false","\"state\":\"IN_CONSULTATION\"",at(roomA));
  var after=db.find(ticket);
  assertEquals(2,after.revision(),"the revision the doctor's screen holds is still current");
  assertEquals(visit,after.triageCaseId());
  assertEquals(before.encounterId(),after.encounterId());
  assertEquals(0,SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE subject_id=? AND action='queue.refreshed'",ticket));
  // The doctor finishes with the revision they hold.
  expect(act(DOCTOR,ticket,"COMPLETE",2,null),200,"COMPLETED");
 }

 @Test void aMovedTicketKeepsItsWaitingTimeOnlyWithinTheSameTriageCase()throws Exception{
  UUID visit=UUID.randomUUID(),later=UUID.randomUUID();
  UUID first=entryId(send(NURSE,roomA,visit));
  Thread.sleep(20);
  // The same visit sent to another room: the wait already served counts there.
  UUID second=entryId(send(NURSE,roomB,visit));
  assertEquals(db.find(first).queuedAt(),db.find(second).queuedAt());
  Thread.sleep(20);
  // Another triage case moves the ticket too, and starts waiting now.
  var moved=send(NURSE,roomA,later);
  expect(moved,200,"\"moved\":true",at(roomA));
  UUID third=entryId(moved);
  assertTrue(db.find(third).queuedAt().isAfter(db.find(second).queuedAt()),"a ticket for another triage case does not inherit the earlier wait");
  assertEquals(later,db.find(third).triageCaseId());
  assertEquals(1,live());
 }

 /** The visit a ticket carries is the visit of its triage case: a ticket for another case never brings the earlier visit along (it would be opened and written in). */
 @Test void aTicketForAnotherTriageCaseDoesNotInheritTheEarlierVisit()throws Exception{
  UUID caseA=UUID.randomUUID(),caseB=UUID.randomUUID(),caseC=UUID.randomUUID(),visitA=UUID.randomUUID(),visitB=UUID.randomUUID();
  Instant now=Instant.now();
  db.enqueue(nurse,new ConsultationJdbc.NewEntry(patient,roomA,"TRIAGE",caseA,visitA,null,false,null),now);
  // The same case sent to another room keeps its visit, and so does a request that names no case.
  UUID sameCase=db.enqueue(nurse,new ConsultationJdbc.NewEntry(patient,roomB,"TRIAGE",caseA,null,null,false,null),now).entryId();
  assertEquals(visitA,db.find(sameCase).encounterId());
  UUID noCase=db.enqueue(nurse,new ConsultationJdbc.NewEntry(patient,roomA,"REGISTRATION",null,null,null,false,null),now).entryId();
  assertEquals(visitA,db.find(noCase).encounterId());
  assertEquals(caseA,db.find(noCase).triageCaseId());
  // Another triage case, moved to another room without naming a visit: the earlier visit is not carried over.
  var moved=db.enqueue(nurse,new ConsultationJdbc.NewEntry(patient,roomB,"TRIAGE",caseB,null,null,false,null),now);
  assertTrue(moved.moved());
  assertEquals(caseB,db.find(moved.entryId()).triageCaseId());
  assertNull(db.find(moved.entryId()).encounterId(),"a ticket moved for another triage case must not carry the earlier visit");
  // A visit named with the request is always taken.
  db.enqueue(nurse,new ConsultationJdbc.NewEntry(patient,roomB,"TRIAGE",caseB,visitB,null,false,null),now);
  assertEquals(visitB,db.find(moved.entryId()).encounterId());
  // Another triage case at the same room, again without a visit: the ticket takes the case and drops the earlier visit.
  var refreshed=db.enqueue(nurse,new ConsultationJdbc.NewEntry(patient,roomB,"TRIAGE",caseC,null,null,false,null),now);
  assertEquals(moved.entryId(),refreshed.entryId());
  assertEquals(caseC,db.find(refreshed.entryId()).triageCaseId());
  assertNull(db.find(refreshed.entryId()).encounterId(),"a ticket refreshed for another triage case must not keep the earlier visit");
  assertEquals(1,live());
 }

 // ---- Smaller rules of the queue

 @Test void theDoctorsOwnConsultationsSayWhenThereAreMoreThanAreShown()throws Exception{
  var asDoctor=new ConsultationJdbc(f.scoped(doctor));
  for(int n=0;n<ConsultationJdbc.OWN_CONSULTATIONS;n++)startAnother(asDoctor);
  // Exactly as many as are shown: nothing was left out.
  expect(get(DOCTOR,"?scope=mine-in-consultation"),200,"\"truncated\":false");
  startAnother(asDoctor);
  expect(get(DOCTOR,"?scope=mine-in-consultation"),200,"\"truncated\":true");
  // What is left out is the oldest, never the patient the doctor has just started with.
  var kept=asDoctor.inConsultationBy(doctorId).subList(0,ConsultationJdbc.OWN_CONSULTATIONS);
  for(int n=1;n<kept.size();n++)assertFalse(kept.get(n).startedAt().isAfter(kept.get(n-1).startedAt()),"newest first");
 }

 @Test void aCommandIdSentForTwoTicketsAtTheSameMomentIsCarriedOutOnceAndRefusedOnceAsReused()throws Exception{
  var asDoctor=new ConsultationJdbc(f.scoped(doctor));
  UUID one=db.enqueue(nurse,new ConsultationJdbc.NewEntry(patient,roomA,"REGISTRATION",null,null,null,false,null),Instant.now()).entryId();
  UUID two=db.enqueue(nurse,new ConsultationJdbc.NewEntry(f.patient(),roomA,"REGISTRATION",null,null,null,false,null),Instant.now()).entryId();
  UUID command=UUID.randomUUID();
  var pool=Executors.newFixedThreadPool(2);
  var go=new CountDownLatch(1);
  List<String> answers;
  try{
   var both=new ArrayList<Future<String>>();
   for(UUID ticket:List.of(one,two))both.add(pool.submit(()->{
    go.await();
    try{return asDoctor.act(doctor,ticket,"START",1,null,command,null,Instant.now()).state();}
    catch(ConsultationJdbc.Refused refused){return refused.code();}
   }));
   go.countDown();
   answers=List.of(both.get(0).get(60,TimeUnit.SECONDS),both.get(1).get(60,TimeUnit.SECONDS));
  }finally{pool.shutdownNow();}
  // Never a storage failure: one start, one refusal that names the cause.
  assertEquals(1,answers.stream().filter("IN_CONSULTATION"::equals).count(),answers.toString());
  assertEquals(1,answers.stream().filter("command_id_reused"::equals).count(),answers.toString());
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_queue_entries WHERE entry_id IN (?,?) AND state='IN_CONSULTATION' AND revision=2",one,two));
  // Nothing of the refused request was kept: its ticket still waits at its first revision.
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_queue_entries WHERE entry_id IN (?,?) AND state='WAITING' AND revision=1",one,two));
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_queue_commands WHERE command_id=?",command));
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE subject_id IN (?,?) AND action='queue.start'",one,two));
  // In sequence the same id is refused for the other ticket too, and a fresh id starts it.
  UUID waiting=db.find(one).state().equals("WAITING")?one:two;
  assertEquals("command_id_reused",assertThrows(ConsultationJdbc.Refused.class,()->asDoctor.act(doctor,waiting,"START",1,null,command,null,Instant.now())).code());
  assertEquals("IN_CONSULTATION",asDoctor.act(doctor,waiting,"START",1,null,UUID.randomUUID(),null,Instant.now()).state());
 }

 @Test void aRetryIsAnsweredFromItsFirstAnswerEvenAfterTheAssignmentChangedAndOnlyToThePersonWhoAsked()throws Exception{
  UUID ticket=entryId(send(NURSE,roomA,null));
  UUID command=UUID.randomUUID();
  expect(act(DOCTOR,ticket,"START",1,command),200,"IN_CONSULTATION","\"revision\":2","\"replay\":false");
  // The reply was lost, and before the retry the doctor was taken off the point.
  db.unassign(nurse,roomA,doctorId,"DOCTOR",Instant.now());
  expect(act(DOCTOR,ticket,"START",1,command),200,"IN_CONSULTATION","\"revision\":2","\"replay\":true");
  // Nobody else is answered from it: the same command id and request from another clinician, another facility, a job without permission.
  expect(act(OTHER_DOCTOR,ticket,"START",1,command),403,"permission_denied");
  expect(act(ELSEWHERE,ticket,"START",1,command),404,"not_found");
  expect(act(CASHIER,ticket,"START",1,command),403,"permission_denied");
  assertEquals(2,db.find(ticket).revision());
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_queue_commands WHERE command_id=?",command));
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE subject_id=? AND action='queue.start'",ticket));
  // Whoever started a consultation can finish it, also after leaving the point.
  expect(act(DOCTOR,ticket,"COMPLETE",2,UUID.randomUUID()),200,"COMPLETED");
 }

 private HttpResponse<String> back(String token)throws Exception{return post(token,"/returns","{\"commandId\":\""+UUID.randomUUID()+"\",\"patientId\":\""+patient+"\"}");}

 /** "Patient is back" pressed again after a lost reply, with the same or another command, answers the same ticket and writes nothing more. */
 @Test void aPausedPatientMarkedBackTwiceIsBackOnce()throws Exception{
  UUID ticket=entryId(send(NURSE,roomA,null));
  expect(act(DOCTOR,ticket,"START",1,null),200,"IN_CONSULTATION");
  expect(post(DOCTOR,"/"+ticket,"{\"action\":\"PAUSE\",\"expectedRevision\":2,\"reason\":\"waiting for results\"}"),200,"IN_CONSULTATION");
  String body="{\"commandId\":\""+UUID.randomUUID()+"\",\"patientId\":\""+patient+"\"}";
  assertEquals(200,post(DOCTOR,"/returns",body).statusCode());
  int revision=db.find(ticket).revision();
  assertEquals(200,post(DOCTOR,"/returns",body).statusCode());assertEquals(200,back(DOCTOR).statusCode());
  assertEquals(revision,db.find(ticket).revision());
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE subject_id=? AND action='queue.return'",ticket));
 }

 @Test void onlyTheStarterFinishesAndAColleagueTakesOverWithAReason()throws Exception{
  UUID ticket=entryId(send(NURSE,roomA,null));
  expect(act(DOCTOR,ticket,"START",1,null),200,"IN_CONSULTATION");
  db.assign(nurse,roomA,new ConsultationJdbc.Staff(otherDoctorId,"DOCTOR","Synthetic doctor two"),Instant.now());
  for(String action:List.of("COMPLETE","REMOVE"))expect(act(OTHER_DOCTOR,ticket,action,2,null),409,"started_by_colleague");
  expect(act(NURSE,ticket,"REMOVE",2,null),409,"started_by_colleague");
  expect(post(OTHER_DOCTOR,"/"+ticket,"{\"action\":\"TAKE_OVER\",\"expectedRevision\":2}"),400,"invalid_request");
  expect(post(NURSE,"/"+ticket,"{\"action\":\"TAKE_OVER\",\"expectedRevision\":2,\"reason\":\"end of shift\"}"),403,"permission_denied");
  String told="SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='consultation.taken_over'";
  assertEquals(0,SafetyPgFixture.count(told,ticket),"a refused takeover tells nobody");
  expect(post(OTHER_DOCTOR,"/"+ticket,"{\"action\":\"TAKE_OVER\",\"expectedRevision\":2,\"reason\":\"end of shift\"}"),200,"IN_CONSULTATION","\"revision\":3");
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE subject_id=? AND action='queue.take_over' AND reason LIKE 'from "+doctorId+": end of shift'",ticket));
  // the first doctor is told once; the reason stays in the audit
  assertEquals(1,SafetyPgFixture.count(told+" AND payload->>'firstDoctorId'='"+doctorId+"' AND payload::text NOT LIKE '%end of shift%'",ticket));
  expect(act(DOCTOR,ticket,"COMPLETE",3,null),409,"started_by_colleague");
  expect(act(OTHER_DOCTOR,ticket,"COMPLETE",3,null),200,"COMPLETED");
 }

 @Test void aConsultationNobodyFinishedStopsHoldingThePatientAfterTheHospitalsLimit()throws Exception{
  UUID ticket=entryId(send(NURSE,roomA,null));
  expect(act(DOCTOR,ticket,"START",1,null),200,"IN_CONSULTATION");
  expect(send(NURSE,roomB,null),409,"in_consultation");
  try(var c=SafetyPgFixture.admin()){SafetyPgFixture.exec(c,"UPDATE consultation_queue_entries SET started_at=now()-interval '25 hours',queued_at=now()-interval '26 hours',called_at=NULL WHERE entry_id=?",ticket);}
  expect(send(NURSE,roomB,null),201,"\"created\":true",at(roomB));
  assertEquals("REMOVED",db.find(ticket).state());
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE subject_id=? AND action='queue.not_finished'",ticket));
  assertEquals(1,live());
 }

 /** An open critical result of a patient. Fixture only: the laboratory's own entry is not under test, so its keys and triggers are passed over. */
 private UUID criticalResult(UUID of)throws Exception{
  UUID result=UUID.randomUUID();
  try(var c=SafetyPgFixture.admin()){
   c.setAutoCommit(false);
   SafetyPgFixture.exec(c,"SET LOCAL session_replication_role = replica");
   SafetyPgFixture.exec(c,"INSERT INTO lab_critical_notifications(tenant_id,facility_id,notification_id,result_id,order_id,patient_id,recipient_id,interpretation,status,created_at) VALUES (?,?,?,?,?,?,?,'CRITICAL_HIGH','OPEN',now())",
    f.tenant,f.fac,UUID.randomUUID(),result,UUID.randomUUID(),of,doctorId);
   c.commit();
  }
  return result;
 }
 private static long audited(UUID ticket,String action,UUID result)throws Exception{
  return SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE subject_id=? AND action=? AND reason=?",ticket,action,"critical result "+result);
 }
 @Test void anOpenCriticalResultNeverStopsTheDoctorAndIsAlwaysInTheAudit()throws Exception{
  UUID seen=criticalResult(patient),unsaid=criticalResult(patient),stranger=criticalResult(f.patient());
  UUID ticket=entryId(send(NURSE,roomA,null));
  expect(act(DOCTOR,ticket,"START",1,null),200,"IN_CONSULTATION");
  String list="\"seenCriticalResults\":[\""+seen+"\",\""+stranger+"\"]";
  expect(post(DOCTOR,"/"+ticket,"{\"action\":\"PAUSE\",\"expectedRevision\":2,\"reason\":\"x\","+list+"}"),400,"invalid_request");
  expect(post(DOCTOR,"/"+ticket,"{\"action\":\"COMPLETE\",\"expectedRevision\":2,\"seenCriticalResults\":[\"x\"]}"),400,"invalid_request");
  UUID command=UUID.randomUUID();
  String finish="{\"action\":\"COMPLETE\",\"expectedRevision\":2,\"commandId\":\""+command+"\","+list+"}";
  expect(post(DOCTOR,"/"+ticket,finish),200,"COMPLETED","\"replay\":false");
  expect(post(DOCTOR,"/"+ticket,finish),200,"COMPLETED","\"replay\":true");
  // The same command id with another list is another request.
  expect(act(DOCTOR,ticket,"COMPLETE",2,command),409,"command_id_reused");
  assertEquals(1,audited(ticket,"queue.critical_seen",seen));
  assertEquals(1,audited(ticket,"queue.critical_not_confirmed",unsaid));
  assertEquals(0,SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE subject_id=? AND reason LIKE ?",ticket,"%"+stranger),"another patient's result is not recorded here");
  assertEquals(2,SafetyPgFixture.count("SELECT count(*) FROM lab_critical_notifications WHERE patient_id=? AND status='OPEN'",patient),"finishing acknowledges nothing");
  // A phone that does not know the field finishes too, without a command id, and the audit says that nothing was confirmed.
  UUID byPhone=entryId(send(NURSE,roomA,null));assertNotEquals(ticket,byPhone);
  expect(act(DOCTOR,byPhone,"START",1,null),200,"IN_CONSULTATION");
  expect(act(DOCTOR,byPhone,"COMPLETE",2,null),200,"COMPLETED");
  assertEquals(1,audited(byPhone,"queue.critical_not_confirmed",seen));
  assertEquals(1,audited(byPhone,"queue.critical_not_confirmed",unsaid));
  assertEquals(0,SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE subject_id=? AND action='queue.critical_seen'",byPhone));
 }

 @Test void aPatientComesBackWithResultsAndIsSentOnWithoutANewArrival()throws Exception{
  UUID ticket=entryId(send(NURSE,roomA,null));
  expect(back(NURSE),200,ticket.toString(),"WAITING");
  expect(act(DOCTOR,ticket,"START",1,null),200,"IN_CONSULTATION");
  expect(back(NURSE),409,"in_consultation");
  expect(act(DOCTOR,ticket,"COMPLETE",2,null),200,"COMPLETED");
  expect(back(CASHIER),403,"permission_denied");
  var returned=back(NURSE);expect(returned,200,"WAITING",at(roomA));
  UUID second=entryId(returned);assertNotEquals(ticket,second);
  assertEquals(second,entryId(back(NURSE)));assertEquals(1,live());
  assertEquals(db.find(ticket).encounterId(),db.find(second).encounterId());
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_queue_entries WHERE entry_id=? AND return_of=? AND return_to=?",second,ticket,doctorId));
  expect(act(DOCTOR,second,"START",1,null),200,"IN_CONSULTATION");
  // Sent on to another point: finished here, waiting there, same visit. The repeated request changes nothing more.
  expect(post(DOCTOR,"/"+second,"{\"action\":\"SEND_TO\",\"expectedRevision\":2}"),400,"invalid_request");
  String on="{\"action\":\"SEND_TO\",\"expectedRevision\":2,\"pointId\":\""+roomB+"\",\"commandId\":\""+UUID.randomUUID()+"\"}";
  expect(post(DOCTOR,"/"+second,on),200,"COMPLETED","\"replay\":false");
  expect(post(DOCTOR,"/"+second,on),200,"COMPLETED","\"replay\":true");
  assertEquals(1,live());
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_queue_entries WHERE return_of=? AND point_id=? AND state='WAITING' AND return_to IS NULL",second,roomB));
 }

 @Test void theReasonWrittenAtReceptionIsReadByTheDoctorWhenTriageGaveNone()throws Exception{
  var arrivals=new ConsultationArrivals(f.scoped(nurse));
  UUID ward=arrivals.createQuestion(nurse,UUID.randomUUID(),null,1,"Do you have a fever?","Avez-vous de la fi\u00e8vre ?","YES_NO",List.of(),false,arrival).questionId();
  UUID why=arrivals.createQuestion(nurse,UUID.randomUUID(),null,2,"Reason for visit","Motif","TEXT",List.of(),false,arrival).questionId();
  arrivals.record(nurse,new ConsultationArrivals.NewArrival(UUID.randomUUID(),roomA,"GATE",patient,null,null,"en",List.of(
    new ConsultationArrivals.Answer(ward,"Do you have a fever?","Avez-vous de la fi\u00e8vre ?","YES",null,null),
    new ConsultationArrivals.Answer(why,"Reason for visit","Motif","Synthetic cough\nfor three days",null,null))),LocalDate.now(ZoneOffset.UTC),arrival);
  send(NURSE,roomA,null);
  expect(get(DOCTOR,""),200,"\"reasonForVisit\":\"Synthetic cough for three days\"");
 }

 @Test void onlyARemovalRecordsTheReasonATicketEnded()throws Exception{
  UUID ticket=entryId(send(NURSE,roomA,null));
  // A reason sent with a call, a start or a finish is kept in the audit trail, not as the reason the ticket ended.
  expect(post(NURSE,"/"+ticket,"{\"action\":\"CALL\",\"expectedRevision\":1,\"reason\":\"called at the door\"}"),200,"CALLED");
  expect(post(DOCTOR,"/"+ticket,"{\"action\":\"START\",\"expectedRevision\":2,\"reason\":\"seen now\"}"),200,"IN_CONSULTATION");
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_queue_entries WHERE entry_id=? AND ended_at IS NULL AND end_reason IS NULL",ticket));
  expect(post(DOCTOR,"/"+ticket,"{\"action\":\"COMPLETE\",\"expectedRevision\":3,\"reason\":\"consultation finished\"}"),200,"COMPLETED");
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_queue_entries WHERE entry_id=? AND state='COMPLETED' AND ended_at IS NOT NULL AND end_reason IS NULL",ticket));
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE subject_id=? AND action='queue.complete' AND reason='consultation finished'",ticket));
  // A removal does record its reason.
  UUID removed=entryId(send(NURSE,roomA,null));
  expect(act(NURSE,removed,"REMOVE",1,null),200,"REMOVED");
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_queue_entries WHERE entry_id=? AND state='REMOVED' AND end_reason='left'",removed));
 }
}
