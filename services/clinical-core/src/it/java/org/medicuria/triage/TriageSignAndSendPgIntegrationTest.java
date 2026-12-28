package org.medicuria.triage;

import java.net.*;
import java.net.http.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.*;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.http.BearerAdmission;
import org.medicuria.parity.ClinicalTestServer;
import org.medicuria.safety.SafetyPgFixture;
import org.medicuria.security.*;
import org.postgresql.ds.PGSimpleDataSource;
import static org.junit.jupiter.api.Assertions.*;

/**
 * First delivery, sign and send (docs/engineering/first-delivery-triage-to-consultation.md, sections 2 and 3): signing the triage assessment with a
 * consultation point queues the patient there, holds them with the reason, or sends them nowhere, and the answer says which. The request to send
 * is stored in the transaction that records the signature; a held request is replaced by a newer one, dropped when it can no longer clear and
 * closed when it is older than the hospital's hold period. The two reads beside the case summary (where the patient stands, what was saved) are
 * exercised here too. Actual command and read handlers, command gateway, eligibility gate and queue store, wired as the synthetic composition
 * root wires them, on PostgreSQL as the restricted runtime role. All identities, grants, patients and payment answers are synthetic; the payment
 * answer stands in for M19.
 */
final class TriageSignAndSendPgIntegrationTest {
 private static final SecretKey KEY=new SecretKeySpec(new byte[]{1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32},"AES");
 private static final TriageJdbcPersistence.KeyResolver KEYS=new TriageJdbcPersistence.KeyResolver(){
  public SecretKey activeKey(){return KEY;} public SecretKey resolve(String id){if(!"kms-dev-test-01".equals(id))throw new SecurityException("unknown key");return KEY;} public String activeId(){return "kms-dev-test-01";}};
 /** The triage nurse of the first delivery: she signs, and she may send (triage:queue, triage:handover). */
 private static final Set<String> NURSE_CAPS=Set.of("triage:intake","triage:queue","triage:assess","triage:sign","triage:handover","triage:read");
 private static final String NURSE="synthetic-nurse-0001",SIGNER="synthetic-signer-0001",ELSEWHERE="synthetic-nurse-0002",STRANGER="synthetic-nurse-0003",NO_READ="synthetic-clerk-0001";
 private static final TriagePaymentClearance.Answer PAID=new TriagePaymentClearance.Answer("PAID",true,"acc:3"),UNPAID=new TriagePaymentClearance.Answer("UNPAID",false,null);

 private final SafetyPgFixture f=new SafetyPgFixture();
 private final HttpClient client=HttpClient.newHttpClient();
 /** What M19 answers for a visit (triage case). A visit that is not listed is not paid. */
 private final Map<UUID,TriagePaymentClearance.Answer> payments=new ConcurrentHashMap<>();
 private final UUID station=UUID.randomUUID();
 private ClinicalTestServer server;
 private String base;
 private TriageJdbcPersistence port;
 private TriageCommandCoordinator coordinator;
 private TriagePaymentClearance clearance;
 private TriageAcuityPolicy.Source acuity;
 private ConsultationEligibility eligibility;
 private TriageAuthenticatedCommandGateway gateway;
 private ConsultationJdbc db;
 private UUID patient,roomA,roomB;
 private TrustedAccessContext nurse,signer,elsewhere;

 @BeforeEach void setup() throws Exception {
  Assumptions.assumeTrue(SafetyPgFixture.enabled());
  f.base();
  patient=f.patient();
  nurse=SafetyPgFixture.seeing(f.who(NURSE_CAPS),patient);
  // May sign an assessment, may not send a patient to a doctor.
  signer=SafetyPgFixture.seeing(f.who(Set.of("triage:assess","triage:sign","triage:read")),patient);
  // The same job in another facility of the same hospital group.
  elsewhere=SafetyPgFixture.seeing(f.who(f.tenant,f.fac2,NURSE_CAPS),patient);
  // The same job in this facility without this patient in her care, and a job that may queue patients but not read triage.
  var stranger=f.who(NURSE_CAPS);
  var noRead=SafetyPgFixture.seeing(f.who(Set.of("triage:queue","triage:handover")),patient);
  Map<String,TrustedAccessContext> sessions=Map.of(NURSE,nurse,SIGNER,signer,ELSEWHERE,elsewhere,STRANGER,stranger,NO_READ,noRead);
  var auth=new TrustedSessionAdmission(token->Optional.ofNullable(sessions.get(token)).map(a->new TrustedSessionAdmission.VerifiedIdentity(
    "synthetic","medicuria-test",a.actorId(),a.tenantId(),a.facilityId(),f.now.minusSeconds(30),f.now.plusSeconds(600),true,false)),
    id->sessions.values().stream().filter(a->a.actorId().equals(id.actor())).map(a->new TrustedSessionAdmission.Privileges(a.capabilities(),a.permittedPatientIds(),true,true)).findFirst(),
    "synthetic","medicuria-test");
  var source=new PGSimpleDataSource();
  source.setUrl(SafetyPgFixture.env("MEDICURIA_CC_TEST_JDBC_URL"));source.setUser(SafetyPgFixture.env("MEDICURIA_CC_TEST_DB_USER"));source.setPassword(SafetyPgFixture.env("MEDICURIA_CC_TEST_DB_PASSWORD"));
  port=new TriageJdbcPersistence(source,KEYS);
  coordinator=new TriageCommandCoordinator(port,TestPatientGates.ALLOW_ALL);
  clearance=(a,p,c)->payments.getOrDefault(c,UNPAID);
  acuity=a->Optional.empty();
  eligibility=new ConsultationEligibility(a->f.scoped(a),port,
    (t,fa,p)->port.caseIdsByPatient(t,fa,List.of(p),50,true).getOrDefault(p,List.of()),clearance,acuity,Clock.systemUTC());
  // As SyntheticTestCompositionRoot wires the first delivery (the call announcer is left out: nothing here depends on it).
  gateway=new TriageAuthenticatedCommandGateway(coordinator,acuity,eligibility.atTriage())
    .followedBy((a,c,destination,at)->eligibility.store(a).followTriage(a,c,destination,at))
    .onTriageSigned((a,c,at)->eligibility.releaseAfterTriageSigned(a,c))
    .sendingSignedTo(eligibility);
  db=new ConsultationJdbc(f.scoped(nurse));
  roomA=db.create(nurse,UUID.randomUUID(),"ROOM_A","Room A","Salle A","",Instant.now()).pointId();
  roomB=db.create(nurse,UUID.randomUUID(),"ROOM_B","Room B","Salle B","",Instant.now()).pointId();
  TriageCommandHttpHandler.ClinicalEvidenceSource evidence=(a,p,cap,n)->Optional.of(new TrustedClinicalAccessEvidence(a.tenantId(),a.facilityId(),a.actorId(),p,n.minusSeconds(60),n.plusSeconds(600),true,true,true,true,true,true,true,a.capabilities()));
  var handler=new TriageCommandHttpHandler(new BearerAdmission(auth),evidence,gateway,Clock.systemUTC())
    .reportingHandoff((a,p,caseId)->{var h=eligibility.handoff(a,p,caseId);return new TriageCommandHttpHandler.Handoff(h.outcome(),h.pointId(),h.waitingReason());});
  var reads=new TriageReadHttpHandler(new BearerAdmission(auth),evidence,new TriageAuthenticatedReadGateway(port),Clock.systemUTC())
    .reportingHandoff((a,p,caseId)->{var h=eligibility.handoff(a,p,caseId);return new TriageReadHttpHandler.Handoff(h.outcome(),h.pointId(),h.waitingReason(),h.ticketState());});
  // On the service's own web server (Spring Boot host).
  // Reads and commands share the path prefix, told apart as the composition root tells them apart.
  // The triage board the nurse works from, as the composition root wires it.
  org.medicuria.longitudinal.LongitudinalHttpHandler.ClinicalEvidenceSource boardEvidence=evidence::resolve;
  com.sun.net.httpserver.HttpHandler board=new TriageFacilityQueueHttpHandler(new BearerAdmission(auth),boardEvidence,port::caseIdsByPatient,new TriageAuthenticatedReadGateway(port),Clock.systemUTC())
    .reportingStandings((a,p,caseId)->{var h=eligibility.handoff(a,p,caseId);return new TriageReadHttpHandler.Handoff(h.outcome(),h.pointId(),h.waitingReason(),h.ticketState());});
  server=ClinicalTestServer.start(Map.of(
    "/api/v1/triage/patients",x->{if(TriageReadHttpHandler.route(x.getRequestURI())!=null)reads.handle(x);else handler.handle(x);},
    "/api/v1/triage/facility-queue",board));
  base=server.baseUrl();
 }
 @AfterEach void stop(){if(server!=null)server.close();}

 /** Sending a patient waits for whoever is saving the case, so the ticket carries that change; reading where the patient stands does not wait. */
 @Test void sendingWaitsForACaseBeingSavedAndReadingDoesNot()throws Exception{
  UUID caseId=UUID.randomUUID();
  coordinator.arrive(nurse,proof(nurse),scope(caseId),command(0),null);
  assertEquals("AWAITING_VITALS",admit(roomA,"TRIAGE",caseId).state());
  var pool=Executors.newSingleThreadExecutor();
  try(var saving=SafetyPgFixture.admin()){
   saving.setAutoCommit(false);
   try(var s=saving.prepareStatement("SELECT 1 FROM medicuria_triage_secure_cases_quarantine WHERE case_id=? FOR UPDATE")){s.setObject(1,caseId);assertTrue(s.executeQuery().next());}
   // A lock that is waited for ends in the stored reason after three seconds, so the time is what tells the two apart.
   assertTimeout(Duration.ofSeconds(2),()->assertEquals("HELD",eligibility.handoff(nurse,patient,caseId).outcome()));
   var sending=pool.submit(()->admit(roomA,"TRIAGE",caseId));
   assertThrows(TimeoutException.class,()->sending.get(700,TimeUnit.MILLISECONDS),"the case is being saved");
   saving.rollback();
   assertEquals("AWAITING_VITALS",sending.get(20,TimeUnit.SECONDS).state());
  }finally{pool.shutdownNow();}
 }
 // ---- the triage steps before the signature, through the same gateway
 /**
  * Found by the signed-in journey. The board keeps each user's answer for a moment, so that a burst of writes cannot force one read per
  * request. The user who has just recorded a step must still see it at once: otherwise her row keeps offering the step she has just taken.
  * A colleague's copy may be up to the settle time old, never longer.
  */
 @Test void theBoardShowsAUserHerOwnStepAtOnce()throws Exception{
  UUID caseId=UUID.randomUUID();
  int r=coordinator.arrive(nurse,proof(nurse),scope(caseId),command(0),null).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.reference("QUEUE_ENQUEUE",station));
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.text("FIRST_LOOK","NO_EMERGENCY_SIGNS"));
  payments.put(caseId,PAID);
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.simple("QUEUE_CALL"));
  // Both read the board: each now has a copy that is less than a second old.
  assertTrue(boardRow(NURSE,caseId).contains("\"stage\":\"CALLED\""),boardRow(NURSE,caseId));
  assertTrue(boardRow(SIGNER,caseId).contains("\"stage\":\"CALLED\""));
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.simple("ASSESSMENT_BEGIN"));
  String own=boardRow(NURSE,caseId);
  assertTrue(own.contains("\"stage\":\"ASSESSING\"")&&own.contains("\"revision\":"+r),"the nurse who started the assessment still reads: "+own);
  // And again after her next step, read at once.
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.observation("OBSERVATION_RECORD",
    new TriageCase.Observation(UUID.randomUUID(),"pulse","72","/min",Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MICROS),nurse.actorId(),null)));
  assertTrue(boardRow(NURSE,caseId).contains("\"revision\":"+r),"her next step is on the board at once");
  Thread.sleep(1100);
  assertTrue(boardRow(SIGNER,caseId).contains("\"revision\":"+r),"a colleague sees it within the settle time");
 }
 /** The list of signed cases answers with one read what the single reads of the case answer: why the patient came and where they stand. */
 @Test void theSignedListCarriesTheReasonAndTheStanding()throws Exception{
  UUID caseId=UUID.randomUUID();
  int r=readyToSign(caseId,false,"Synthetic cough");
  payments.put(caseId,PAID);
  expect(post(NURSE,caseId,sign(UUID.randomUUID(),r,roomA)),200,queuedAt(roomA));
  var list=client.send(HttpRequest.newBuilder(URI.create(base+"/api/v1/triage/facility-queue?view=AWAITING_PRIORITY")).header("Authorization","Bearer "+NURSE).header("Accept","application/json").GET().build(),HttpResponse.BodyHandlers.ofString());
  expect(list,200,"\"visitReason\":\"Synthetic cough\"","\"standing\":"+standing(queuedAt(roomA),"WAITING"));
  assertEquals(standing(queuedAt(roomA),"WAITING"),get(NURSE,caseId,"/handoff").body());
 }
 private TrustedClinicalAccessEvidence proof(TrustedAccessContext a){
  Instant n=Instant.now();
  return new TrustedClinicalAccessEvidence(a.tenantId(),a.facilityId(),a.actorId(),patient,n.minusSeconds(600),n.plusSeconds(600),true,true,true,true,true,true,true,a.capabilities());
 }
 private TriagePersistencePort.Scope scope(UUID caseId){return new TriagePersistencePort.Scope(f.tenant,f.fac,patient,caseId);}
 private TriageCommand command(int expected){return new TriageCommand(UUID.randomUUID(),nurse.actorId(),Instant.now(),expected,"Synthetic rationale");}
 private int step(UUID caseId,int revision,TriageAuthenticatedCommandGateway.Input input){
  return gateway.execute(nurse,proof(nurse),scope(caseId),command(revision),input).revision();
 }
 /**
  * Arrival, triage queue, first look, call, assessment begun and one measurement: the case is ready to be signed. Returns its revision.
  * A routine patient is called on a cleared payment, as the rule requires; the payment answer is then withdrawn, so each test states what
  * M19 answers at the moment of signing. An emergency is called without M19 being asked.
  */
 private int readyToSign(UUID caseId,boolean emergency){return readyToSign(caseId,emergency,null);}
 /** The same, with the reason for the visit recorded at arrival when {@code reason} is given. */
 private int readyToSign(UUID caseId,boolean emergency,String reason){
  int r=coordinator.arrive(nurse,proof(nurse),scope(caseId),command(0),null).revision();
  if(reason!=null)r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.text("ARRIVAL_REASON",reason));
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.reference("QUEUE_ENQUEUE",station));
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.text("FIRST_LOOK",emergency?"EMERGENCY":"NO_EMERGENCY_SIGNS"));
  if(!emergency)payments.put(caseId,PAID);
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.simple("QUEUE_CALL"));
  payments.remove(caseId);
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.simple("ASSESSMENT_BEGIN"));
  return step(caseId,r,TriageAuthenticatedCommandGateway.Input.observation("OBSERVATION_RECORD",
    new TriageCase.Observation(UUID.randomUUID(),"pulse","72","/min",Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MICROS),nurse.actorId(),null)));
 }
 private TriageCase stored(UUID caseId){return port.<TriageCase>transaction(t->t.loadLocked(scope(caseId)));}
 private void assertNotSigned(UUID caseId,int revision){
  TriageCase c=stored(caseId);
  assertEquals(revision,c.revision(),"the case was not changed");assertFalse(c.assessedSigned());assertEquals(TriageCase.Stage.ASSESSING,c.stage());
 }

 // ---- the signature, over HTTP
 private HttpResponse<String> post(String token,UUID caseId,String body)throws Exception{
  return client.send(HttpRequest.newBuilder(URI.create(base+"/api/v1/triage/patients/"+patient+"/cases/"+caseId+"/commands")).header("Authorization","Bearer "+token)
    .header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString(body)).build(),HttpResponse.BodyHandlers.ofString());
 }
 private HttpResponse<String> get(String token,UUID caseId,String part)throws Exception{
  return client.send(HttpRequest.newBuilder(URI.create(base+"/api/v1/triage/patients/"+patient+"/cases/"+caseId+part)).header("Authorization","Bearer "+token).GET().build(),HttpResponse.BodyHandlers.ofString());
 }
 /** The whole answer of the handoff read: the handoff member as a signature answers it, and the live ticket's state when queued. */
 /** This case's row on the triage board as the session sees it, or "" when the board does not list it. */
 private String boardRow(String token,UUID caseId)throws Exception{
  var r=client.send(HttpRequest.newBuilder(URI.create(base+"/api/v1/triage/facility-queue?view=FACILITY_QUEUE")).header("Authorization","Bearer "+token).header("Accept","application/json").GET().build(),HttpResponse.BodyHandlers.ofString());
  assertEquals(200,r.statusCode(),r.body());
  int at=r.body().indexOf("\"caseId\":\""+caseId+"\"");
  return at<0?"":r.body().substring(r.body().lastIndexOf('{',at),r.body().indexOf('}',at)+1);
 }
 private static String standing(String handoff,String ticketState){return "{"+handoff+",\"ticketState\":"+(ticketState==null?"null":"\""+ticketState+"\"")+"}";}
 private static String sign(UUID commandId,int revision,UUID point){
  return "{\"commandId\":\""+commandId+"\",\"expectedRevision\":"+revision+",\"action\":\"ASSESSMENT_ATTEST\""+(point==null?"":",\"reference\":\""+point+"\"")+"}";
 }
 private static String queuedAt(UUID point){return "\"handoff\":{\"outcome\":\"QUEUED\",\"pointId\":\""+point+"\"}";}
 private static String consultedAt(UUID point){return "\"handoff\":{\"outcome\":\"CONSULTED\",\"pointId\":\""+point+"\"}";}
 private static String heldAt(UUID point,String reason){return "\"handoff\":{\"outcome\":\"HELD\",\"pointId\":\""+point+"\",\"waitingReason\":\""+reason+"\"}";}
 private static final String SENT_NOWHERE="\"handoff\":{\"outcome\":\"NONE\",\"pointId\":null}";
 private static void expect(HttpResponse<String> r,int status,String... markers){
  assertEquals(status,r.statusCode(),r.body());
  for(String m:markers)assertTrue(r.body().contains(m),m+" not in "+r.body());
 }

 // ---- what is stored, read through the admin connection
 private long tickets()throws Exception{return SafetyPgFixture.count("SELECT count(*) FROM consultation_queue_entries WHERE patient_id=?",patient);}
 private long waitingAt(UUID point,UUID caseId)throws Exception{
  return SafetyPgFixture.count("SELECT count(*) FROM consultation_queue_entries WHERE patient_id=? AND point_id=? AND state='WAITING' AND source='TRIAGE' AND triage_case_id=?",patient,point,caseId);
 }
 private long holds()throws Exception{return SafetyPgFixture.count("SELECT count(*) FROM consultation_held_requests WHERE patient_id=?",patient);}
 private long openHolds()throws Exception{return SafetyPgFixture.count("SELECT count(*) FROM consultation_held_requests WHERE patient_id=? AND released_at IS NULL",patient);}
 private long released(UUID point,String outcome)throws Exception{
  return SafetyPgFixture.count("SELECT count(*) FROM consultation_held_requests WHERE patient_id=? AND point_id=? AND released_at IS NOT NULL AND release_outcome=?",patient,point,outcome);
 }
 private long audited(String action)throws Exception{return SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE patient_id=? AND action=?",patient,action);}
 private long audited(String action,String reason)throws Exception{return SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE patient_id=? AND action=? AND reason=?",patient,action,reason);}
 /** Everything a read could have changed: the patient's tickets and their revisions, the held requests, the queue's audit rows, the outbox, the case's events and its revision. */
 private String footprint(UUID caseId)throws Exception{
  return "tickets="+tickets()+";ticketRevisions="+SafetyPgFixture.count("SELECT COALESCE(sum(revision),0) FROM consultation_queue_entries WHERE patient_id=?",patient)
   +";holds="+holds()+";openHolds="+openHolds()
   +";queueAudit="+SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE patient_id=?",patient)
   +";outbox="+SafetyPgFixture.count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=?",f.tenant)
   +";caseEvents="+SafetyPgFixture.count("SELECT count(*) FROM medicuria_triage_secure_events_quarantine WHERE case_id=?",caseId)
   +";caseRevision="+stored(caseId).revision();
 }
 /** The same gate with a later clock and the hospital's hold period: what the relay does some time after a request was held. */
 private ConsultationEligibility eligibilityLater(Duration later,Duration holdPeriod){
  return new ConsultationEligibility(a->f.scoped(a),port,(t,fa,p)->port.caseIdsByPatient(t,fa,List.of(p),50,true).getOrDefault(p,List.of()),clearance,acuity,
    Clock.offset(Clock.systemUTC(),later),holdPeriod);
 }
 private ConsultationJdbc.Enqueued admit(UUID point,String source,UUID caseId){
  return eligibility.store(nurse).admit(nurse,new ConsultationJdbc.NewEntry(patient,point,source,caseId,null,null,false,null),Instant.now());
 }
 private int as(TriageAuthenticatedCommandGateway through,TrustedAccessContext who,UUID caseId,int revision,TriageAuthenticatedCommandGateway.Input input){
  return through.execute(who,proof(who),scope(caseId),new TriageCommand(UUID.randomUUID(),who.actorId(),Instant.now(),revision,"Synthetic rationale"),input).revision();
 }
 /** After the signature: priority by a second person, assignment, handover and closure (the steps of TriagePgIntegrationTest's journey). The case ends closed. */
 private void close(UUID caseId,int revision){
  var plain=new TriageAuthenticatedCommandGateway(coordinator);
  Set<String> all=Set.of("triage:intake","triage:queue","triage:manage","triage:assess","triage:sign","triage:prioritize","triage:handover","triage:receive","triage:read");
  var prioritizer=SafetyPgFixture.seeing(f.who(all),patient);
  var receiver=SafetyPgFixture.seeing(f.who(all),patient);
  int r=as(plain,prioritizer,caseId,revision,TriageAuthenticatedCommandGateway.Input.text("CLINICIAN_PRIORITY_SET","SYNTHETIC-PRIORITY-MARKER-7431"));
  r=as(plain,receiver,caseId,r,TriageAuthenticatedCommandGateway.Input.reference("CLINICIAN_ASSIGNMENT",receiver.actorId()));
  for(var next:List.of(TriageAuthenticatedCommandGateway.Input.simple("HANDOVER_REQUEST"),TriageAuthenticatedCommandGateway.Input.simple("HANDOVER_ACCEPT"),
    TriageAuthenticatedCommandGateway.Input.text("HANDOVER_NOTE","Receiving team aware of current observations"),TriageAuthenticatedCommandGateway.Input.simple("RECEIVER_ACKNOWLEDGEMENT"),
    TriageAuthenticatedCommandGateway.Input.simple("HANDOVER_FINALIZED"),TriageAuthenticatedCommandGateway.Input.simple("TRIAGE_CLOSED")))
   r=as(plain,receiver,caseId,r,next);
  assertEquals(TriageCase.Stage.CLOSED,stored(caseId).stage());
 }
 /** The held requests of this patient in the clinical outbox, oldest first, as the relay would be handed them. */
 private List<ClinicalOutboxDispatcher.Event> heldEvents()throws Exception{
  var out=new ArrayList<ClinicalOutboxDispatcher.Event>();
  try(var c=SafetyPgFixture.admin();var s=c.prepareStatement("SELECT tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload::text,delivery_attempts "
    +"FROM clinical_outbox WHERE tenant_id=? AND aggregate_type='consultation_intent' AND payload->>'patientId'=? ORDER BY created_at,event_id")){
   s.setObject(1,f.tenant);s.setString(2,patient.toString());
   try(var r=s.executeQuery()){
    while(r.next())out.add(new ClinicalOutboxDispatcher.Event(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getString(4),r.getObject(5,UUID.class),
      r.getLong(6),r.getString(7),r.getInt(8),r.getObject(9,UUID.class),r.getString(10),r.getInt(11)+1));
   }
  }
  return out;
 }
 private static String envOr(String k,String d){String v=System.getenv(k);return v==null?d:v;}
 /** The outbox relay's own database role (R006), as OutboxDispatcherPgIntegrationTest connects. */
 private static java.sql.Connection dispatcher()throws java.sql.SQLException{
  var c=java.sql.DriverManager.getConnection(SafetyPgFixture.env("MEDICURIA_CC_TEST_JDBC_URL"),envOr("MEDICURIA_CC_TEST_DISPATCHER_USER","medicuria_outbox_dispatcher"),envOr("MEDICURIA_CC_TEST_DISPATCHER_PASSWORD","cc-ci-only"));
  c.setAutoCommit(false);return c;
 }

 @Test void signingAPaidRoutinePatientWithAPointQueuesThemThereOnce()throws Exception{
  UUID caseId=UUID.randomUUID();int revision=readyToSign(caseId,false);
  payments.put(caseId,PAID);
  var signed=post(NURSE,caseId,sign(UUID.randomUUID(),revision,roomA));
  expect(signed,200,"\"revision\":"+(revision+1),"\"replay\":false",queuedAt(roomA));
  assertTrue(stored(caseId).assessedSigned());
  assertEquals(1,tickets());
  assertEquals(1,waitingAt(roomA,caseId));
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_queue_entries WHERE patient_id=? AND emergency=false AND payment_state='PAID'",patient));
  // The request stored with the signature is closed as queued, and names the ticket it became. Both steps are audited.
  assertEquals(1,audited("hold.recorded"));
  assertEquals(1,audited("hold.queued"));
  assertEquals(1,holds());
  assertEquals(1,released(roomA,"QUEUED"));
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_held_requests h WHERE h.patient_id=? AND h.triage_case_id=? AND h.release_entry_id=(SELECT e.entry_id FROM consultation_queue_entries e WHERE e.patient_id=h.patient_id)",patient,caseId));
  assertEquals(0,openHolds());
 }

 /** V508: the doctor's list shows the reason for the visit and the triage time without reading the triage case; the ticket carries a copy. */
 @Test void theTicketCarriesTheReasonForTheVisitAndTheTimeTriageSigned()throws Exception{
  UUID caseId=UUID.randomUUID();int revision=readyToSign(caseId,false,"Fever\nand  cough");
  payments.put(caseId,PAID);
  expect(post(NURSE,caseId,sign(UUID.randomUUID(),revision,roomA)),200,queuedAt(roomA));
  var ticket=db.find(db.liveFor(patient).orElseThrow().entryId());
  assertEquals("Fever and cough",ticket.reasonForVisit(),"one line, as the list shows it");
  assertEquals(Instant.parse(stored(caseId).metadata().get("attestedAt")),ticket.triagedAt());
  // The case itself is unchanged: the copy is the ticket's.
  assertEquals("Fever\nand  cough",stored(caseId).metadata().get("arrivalReason"));
 }
 @Test void aTicketQueuedWithoutTriageHasNoReasonUntilTriageSendsThePatient()throws Exception{
  UUID ticket=db.enqueue(nurse,new ConsultationJdbc.NewEntry(patient,roomA,"REGISTRATION",null,null,null,false,null),Instant.now()).entryId();
  assertNull(db.find(ticket).reasonForVisit(),"nothing is invented");
  assertNull(db.find(ticket).triagedAt());
  UUID caseId=UUID.randomUUID();int revision=readyToSign(caseId,false,"Headache");
  payments.put(caseId,PAID);
  expect(post(NURSE,caseId,sign(UUID.randomUUID(),revision,roomA)),200,queuedAt(roomA));
  // Triage sends the patient to the point where the ticket already waits: the ticket is refreshed, not replaced (R508).
  var after=db.find(ticket);
  assertEquals(ticket,db.liveFor(patient).orElseThrow().entryId());
  assertEquals("Headache",after.reasonForVisit());
  assertNotNull(after.triagedAt());
  assertEquals(1,tickets());
 }
 @Test void theSameSignatureSentAgainAfterALostReplyReplaysAndQueuesNothingMore()throws Exception{
  UUID caseId=UUID.randomUUID();int revision=readyToSign(caseId,false);
  payments.put(caseId,PAID);
  String body=sign(UUID.randomUUID(),revision,roomA);
  expect(post(NURSE,caseId,body),200,"\"replay\":false",queuedAt(roomA));
  // The reply was lost: the screen sends the identical request again.
  var again=post(NURSE,caseId,body);
  expect(again,200,"\"revision\":"+(revision+1),"\"replay\":true",queuedAt(roomA));
  assertEquals(revision+1,stored(caseId).revision());
  assertEquals(1,tickets());
  assertEquals(1,waitingAt(roomA,caseId));
  assertEquals(1,audited("queue.added"));
  assertEquals(1,holds(),"the retry recorded no second request");
  assertEquals(1,heldEvents().size(),"nor a second outbox event");
  assertEquals(1,audited("hold.recorded"));
  assertEquals(0,openHolds());
 }

 @Test void anUnpaidRoutinePatientIsHeldForPaymentAndQueuedOnceWhenItClears()throws Exception{
  UUID caseId=UUID.randomUUID();int revision=readyToSign(caseId,false);
  // M19 does not clear the visit at the moment of signing.
  var signed=post(NURSE,caseId,sign(UUID.randomUUID(),revision,roomA));
  expect(signed,200,"\"replay\":false",heldAt(roomA,"AWAITING_PAYMENT"));
  assertTrue(stored(caseId).assessedSigned(),"the signature does not wait for the payment");
  assertEquals(0,tickets());
  assertEquals(1,openHolds());
  // The reason stored with the request is the reason the nurse was told.
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_held_requests WHERE patient_id=? AND point_id=? AND triage_case_id=? AND source='TRIAGE' AND waiting_reason='AWAITING_PAYMENT' AND released_at IS NULL",patient,roomA,caseId));
  assertEquals(1,audited("hold.recorded","AWAITING_PAYMENT"));
  var held=heldEvents();
  assertEquals(1,held.size());
  // The relay looks again while the visit is still unpaid: the patient stays held and the request stays pending.
  var waiting=assertThrows(ClinicalOutboxDispatcher.Unavailable.class,()->eligibility.publish(held.get(0)));
  assertEquals("AWAITING_PAYMENT",waiting.getMessage());
  assertEquals(0,tickets());
  assertEquals(1,openHolds());
  // The cashier takes the payment; the next look queues the patient.
  payments.put(caseId,PAID);
  eligibility.publish(held.get(0));
  assertEquals(1,tickets());
  assertEquals(1,waitingAt(roomA,caseId));
  assertEquals(1,released(roomA,"QUEUED"));
  assertEquals(0,openHolds());
  // The outbox delivers at least once: the same request handed over again changes nothing.
  eligibility.publish(held.get(0));
  assertEquals(1,tickets());
  assertEquals(1,audited("queue.added"));
  assertEquals(0,audited("queue.refreshed"));
 }

 @Test void aHospitalThatDoesNotRequirePaymentFirstSendsTheSignedPatientStraightToTheDoctor()throws Exception{
  // The hospital's administrator switches the workflow rule triage.payment_before_consultation off (V504).
  var admin=f.who(Set.of(org.medicuria.workflowrules.WorkflowRules.CHANGE));
  try(var c=f.scoped(admin).open()){
   org.medicuria.workflowrules.WorkflowRules.change(c,admin,UUID.randomUUID(),org.medicuria.workflowrules.WorkflowRule.TRIAGE_PAYMENT_BEFORE_CONSULTATION.key(),0L,false,"HOSPITAL_CHOICE",Instant.now());
   c.commit();
  }
  eligibility.workflowRules(org.medicuria.workflowrules.WorkflowRules.reader(a->f.scoped(a)));
  UUID caseId=UUID.randomUUID();int revision=readyToSign(caseId,false);
  // M19 does not clear the visit, and is not needed: the patient is queued at signing, recorded as payment not required.
  var signed=post(NURSE,caseId,sign(UUID.randomUUID(),revision,roomA));
  expect(signed,200,"\"replay\":false",queuedAt(roomA));
  assertEquals(1,tickets());
  assertEquals(1,waitingAt(roomA,caseId));
  assertEquals(0,openHolds());
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_queue_entries WHERE patient_id=? AND payment_state='NOT_REQUIRED' AND emergency=false",patient));
  // Switched back on, the next routine patient waits for payment again: the rule applies to the next action at once.
  try(var c=f.scoped(admin).open()){
   org.medicuria.workflowrules.WorkflowRules.change(c,admin,UUID.randomUUID(),org.medicuria.workflowrules.WorkflowRule.TRIAGE_PAYMENT_BEFORE_CONSULTATION.key(),1L,true,"HOSPITAL_CHOICE",Instant.now());
   c.commit();
  }
  assertTrue(org.medicuria.workflowrules.WorkflowRules.enforced(org.medicuria.workflowrules.WorkflowRules.reader(a->f.scoped(a)),nurse,org.medicuria.workflowrules.WorkflowRule.TRIAGE_PAYMENT_BEFORE_CONSULTATION));
 }

 @Test void anEmergencyIsQueuedAtOnceWithoutWaitingForPayment()throws Exception{
  UUID caseId=UUID.randomUUID();int revision=readyToSign(caseId,true);
  // M19 was never asked and does not clear the visit.
  var signed=post(NURSE,caseId,sign(UUID.randomUUID(),revision,roomA));
  expect(signed,200,"\"replay\":false",queuedAt(roomA));
  assertTrue(stored(caseId).assessedSigned());
  assertEquals(1,tickets());
  assertEquals(1,waitingAt(roomA,caseId));
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_queue_entries WHERE patient_id=? AND emergency=true",patient));
  assertEquals(0,openHolds());
 }

 /** Reception recorded an emergency that pays later: triage calls the patient without the cashier. A later ordinary visit pays first again. */
 @Test void anEmergencyWhosePaymentReceptionDeferredIsCalledAtTriageAndALaterVisitPaysFirst()throws Exception{
  UUID caseId=UUID.randomUUID();
  int r=coordinator.arrive(nurse,proof(nurse),scope(caseId),command(0),null).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.reference("QUEUE_ENQUEUE",station));
  final int waiting=step(caseId,r,TriageAuthenticatedCommandGateway.Input.text("FIRST_LOOK","NO_EMERGENCY_SIGNS"));
  var call=TriageAuthenticatedCommandGateway.Input.simple("QUEUE_CALL");
  // Nothing deferred yet: the cashier comes first.
  assertEquals(TriageRoutineCallRefused.NOT_CLEARED,assertThrows(TriageRoutineCallRefused.class,()->step(caseId,waiting,call)).code());
  var arrivals=new ConsultationArrivals(f.scoped(nurse));
  var day=LocalDate.now(ZoneId.of("Africa/Douala"));
  Instant earlier=Instant.now().minusSeconds(120);
  var first=arrivals.record(nurse,new ConsultationArrivals.NewArrival(UUID.randomUUID(),roomA,"GATE",null,"Synthetic Emergency",null,"en",List.of()),day,earlier);
  arrivals.identify(nurse,first.arrivalId(),first.revision(),patient,"EMERGENCY","EMERGENCY_PAY_LATER","Synthetic no money on arrival",earlier);
  assertEquals("EMERGENCY_PAYMENT_DEFERRED",eligibility.atTriage().current(nurse,patient,caseId).state());
  step(caseId,waiting,call);
  assertEquals("EMERGENCY_PAYMENT_DEFERRED",stored(caseId).metadata().get("paymentState"));
  // The patient comes again for something ordinary: the earlier emergency clears nothing.
  var second=arrivals.record(nurse,new ConsultationArrivals.NewArrival(UUID.randomUUID(),roomB,"GATE",null,"Synthetic Again",null,"en",List.of()),day,Instant.now());
  arrivals.identify(nurse,second.arrivalId(),second.revision(),patient,"NEW_PROBLEM","SEND_TO_CASHIER",null,Instant.now());
  assertEquals(UNPAID,eligibility.atTriage().current(nurse,patient,UUID.randomUUID()));
 }

 /** Paid at reception for room A; the triage case was opened apart from the arrival and the nurse sends the patient to room B. */
 @Test void aFeePaidAtReceptionCountsAtAnotherPointAndOnlyForItsOwnVisit()throws Exception{
  var none=new TriagePaymentClearance.Answer("NO_ACCOUNT",false,null);
  var arrivals=new ConsultationArrivals(f.scoped(nurse));
  var day=LocalDate.now(ZoneId.of("Africa/Douala"));
  Instant earlier=Instant.now().minusSeconds(300);
  var first=arrivals.record(nurse,new ConsultationArrivals.NewArrival(UUID.randomUUID(),roomA,"GATE",null,"Synthetic Paid",null,"en",List.of()),day,earlier);
  arrivals.identify(nurse,first.arrivalId(),first.revision(),patient,"NEW_PROBLEM","SEND_TO_CASHIER",null,earlier);
  UUID caseId=UUID.randomUUID();
  payments.put(caseId,PAID);readyToSign(caseId,false);payments.put(caseId,none);
  payments.put(first.arrivalId(),UNPAID);
  assertEquals("UNPAID",eligibility.atTriage().current(nurse,patient,caseId).state(),"unpaid stays held");
  payments.put(first.arrivalId(),PAID);
  assertEquals("PAID",eligibility.atTriage().current(nurse,patient,caseId).state());
  expect(post(NURSE,caseId,sign(UUID.randomUUID(),stored(caseId).revision(),roomB)),200,queuedAt(roomB));
  // A doctor has finished this visit. A later case of the patient is another visit: the first fee does not pay for it.
  try(var c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"UPDATE consultation_queue_entries SET state='COMPLETED',started_at=clock_timestamp(),ended_at=clock_timestamp() WHERE triage_case_id='"+caseId+"'");
  }
  UUID later=UUID.randomUUID();payments.put(later,none);
  assertEquals("NO_ACCOUNT",eligibility.atTriage().current(nurse,patient,later).state(),"the fee of a finished visit clears nothing");
  assertEquals("PAID",eligibility.atTriage().current(nurse,patient,caseId).state(),"the same case keeps its own fee");
  // Reception registers the patient again; the new visit's own arrival has no account yet. The older paid arrival must not answer.
  var second=arrivals.record(nurse,new ConsultationArrivals.NewArrival(UUID.randomUUID(),roomB,"GATE",null,"Synthetic Again",null,"en",List.of()),day,Instant.now());
  arrivals.identify(nurse,second.arrivalId(),second.revision(),patient,"NEW_PROBLEM","SEND_TO_CASHIER",null,Instant.now());
  payments.put(second.arrivalId(),none);
  assertEquals("NO_ACCOUNT",eligibility.atTriage().current(nurse,patient,second.arrivalId()).state());
 }

 /** Reception, the triage desk and the cashier say the same about one patient: held for payment, then released, then called. */
 @Test void receptionShowsAtTheCashierWhileTriageHoldsAnUnpaidPatient()throws Exception{
  var arrivals=new ConsultationArrivals(f.scoped(nurse));
  var day=LocalDate.now(ZoneId.of("Africa/Douala"));
  var arrival=arrivals.record(nurse,new ConsultationArrivals.NewArrival(UUID.randomUUID(),roomA,"GATE",null,"Synthetic Unpaid",null,"en",List.of()),day,Instant.now());
  arrivals.identify(nurse,arrival.arrivalId(),arrival.revision(),patient,"NEW_PROBLEM","SEND_TO_CASHIER",null,Instant.now());
  var none=new TriagePaymentClearance.Answer("NO_ACCOUNT",false,null);
  payments.put(arrival.arrivalId(),none); // charged at triage: billing knows nothing of the arrival itself
  var fee=ConsultationArrivals.ReceptionFee.over(clearance,eligibility::heldAtTriage,nurse);
  java.util.function.Supplier<String> shown=()->ConsultationArrivals.withReceptionFee(arrivals.day(day,roomA,10).getFirst(),fee).paymentState();
  assertNull(shown.get(),"no triage case yet: the patient waits for triage");
  UUID caseId=UUID.randomUUID();
  int r=coordinator.arrive(nurse,proof(nurse),scope(caseId),command(0),null).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.reference("QUEUE_ENQUEUE",station));
  final int waiting=step(caseId,r,TriageAuthenticatedCommandGateway.Input.text("FIRST_LOOK","NO_EMERGENCY_SIGNS"));
  var call=TriageAuthenticatedCommandGateway.Input.simple("QUEUE_CALL");
  for(var answer:List.of(UNPAID,none)){
   payments.put(caseId,answer);
   assertEquals(TriageRoutineCallRefused.NOT_CLEARED,assertThrows(TriageRoutineCallRefused.class,()->step(caseId,waiting,call)).code());
   assertEquals("AWAITING_PAYMENT",shown.get(),"held at triage: at the cashier for reception too");
   assertEquals(1L,((Map<?,?>)arrivals.dayCounts(day,roomA,ZoneId.of("Africa/Douala"),fee).get("byStage")).get("AT_CASHIER"),"the figures say the same");
  }
  payments.put(caseId,TriagePaymentClearance.Answer.UNAVAILABLE);
  assertNull(shown.get(),"billing did not answer: nobody is sent to the cashier");
  payments.put(caseId,PAID);
  assertNull(shown.get(),"paid: waiting for triage");
  step(caseId,waiting,call);
  payments.put(caseId,UNPAID);
  assertNull(shown.get(),"with the nurse: no longer held");
 }
 @Test void theRequestIsStoredWithTheSignatureAndTheRelayQueuesThePatientWhenNothingElseDoes()throws Exception{
  UUID caseId=UUID.randomUUID();int revision=readyToSign(caseId,false);
  payments.put(caseId,PAID);
  // Requests left pending by earlier tests are not ours: the relay round below must deliver exactly this one.
  try(var c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"UPDATE clinical_outbox SET delivered_at=GREATEST(clock_timestamp(),created_at) WHERE aggregate_type='consultation_intent' AND delivered_at IS NULL AND dead_lettered_at IS NULL");
  }
  // Nothing is stored before the signature.
  assertEquals(0,holds());
  assertEquals(0,heldEvents().size());
  // The signature commits with its request, and the service stops before anything follows it: no step after the commit, no handoff report.
  var alone=new TriageAuthenticatedCommandGateway(coordinator,acuity,clearance).sendingSignedTo(eligibility);
  assertEquals(revision+1,alone.execute(nurse,proof(nurse),scope(caseId),command(revision),TriageAuthenticatedCommandGateway.Input.reference("ASSESSMENT_ATTEST",roomA)).revision());
  assertTrue(stored(caseId).assessedSigned());
  // The request and its outbox event were committed with the signature; nobody is queued yet.
  assertEquals(0,tickets());
  assertEquals(1,openHolds());
  assertEquals(1,heldEvents().size());
  // The relay, as its own database role, finds the request and queues the patient.
  var relay=eligibility.runner(TriageSignAndSendPgIntegrationTest::dispatcher);
  var round=relay.runOnce();
  assertEquals(1,round.delivered());
  assertEquals(0,round.failed());
  assertEquals(1,tickets());
  assertEquals(1,waitingAt(roomA,caseId));
  assertEquals(1,released(roomA,"QUEUED"));
  assertEquals(0,openHolds());
  // A second round has nothing left to do.
  var idle=relay.runOnce();
  assertEquals(0,idle.delivered());
  assertEquals(0,idle.failed());
  assertEquals(1,tickets());
  assertEquals(1,audited("queue.added"));
 }

 @Test void signingWithoutAPointSignsOnlyAndSendsThePatientNowhere()throws Exception{
  UUID caseId=UUID.randomUUID();int revision=readyToSign(caseId,false);
  payments.put(caseId,PAID);
  var signed=post(NURSE,caseId,sign(UUID.randomUUID(),revision,null));
  expect(signed,200,"\"revision\":"+(revision+1),"\"replay\":false",SENT_NOWHERE);
  assertTrue(stored(caseId).assessedSigned());
  assertEquals(0,tickets());
  assertEquals(0,holds());
  assertEquals(0,heldEvents().size());
 }

 @Test void anUnknownConsultationPointRefusesTheSignature()throws Exception{
  UUID caseId=UUID.randomUUID();int revision=readyToSign(caseId,false);
  payments.put(caseId,PAID);
  expect(post(NURSE,caseId,sign(UUID.randomUUID(),revision,UUID.randomUUID())),422,"invalid_request");
  assertNotSigned(caseId,revision);
  assertEquals(0,tickets());
  assertEquals(0,holds());
  assertEquals(0,heldEvents().size());
 }

 @Test void aClosedConsultationPointRefusesTheSignature()throws Exception{
  UUID caseId=UUID.randomUUID();int revision=readyToSign(caseId,false);
  payments.put(caseId,PAID);
  var room=db.point(roomB).orElseThrow();
  db.update(nurse,roomB,room.revision(),room.nameEn(),room.nameFr(),room.department(),false,Instant.now());
  expect(post(NURSE,caseId,sign(UUID.randomUUID(),revision,roomB)),422,"invalid_request");
  assertNotSigned(caseId,revision);
  assertEquals(0,tickets());
  assertEquals(0,holds());
  assertEquals(0,heldEvents().size());
 }

 @Test void signingRightsAloneDoNotAllowSendingThePatientToADoctor()throws Exception{
  UUID caseId=UUID.randomUUID();int revision=readyToSign(caseId,false);
  payments.put(caseId,PAID);
  expect(post(SIGNER,caseId,sign(UUID.randomUUID(),revision,roomA)),404,"not_found");
  assertNotSigned(caseId,revision);
  assertEquals(0,tickets());
  assertEquals(0,holds());
  assertEquals(0,heldEvents().size());
  // The refusal was about sending: the same person signs the same assessment without a destination.
  expect(post(SIGNER,caseId,sign(UUID.randomUUID(),revision,null)),200,"\"replay\":false",SENT_NOWHERE);
  assertTrue(stored(caseId).assessedSigned());
  assertEquals(0,tickets());
  assertEquals(0,holds());
 }

 @Test void aReferenceOnAnActionThatTakesNoneIsStillRefused()throws Exception{
  UUID caseId=UUID.randomUUID();int revision=readyToSign(caseId,false);
  payments.put(caseId,PAID);
  String body="{\"commandId\":\""+UUID.randomUUID()+"\",\"expectedRevision\":"+revision+",\"action\":\"ASSESSMENT_BEGIN\",\"reference\":\""+roomA+"\"}";
  expect(post(NURSE,caseId,body),422,"invalid_request");
  assertNotSigned(caseId,revision);
  assertEquals(0,tickets());
  assertEquals(0,holds());
 }

 @Test void aNewDestinationAtSigningReplacesTheRequestHeldForAnotherPoint()throws Exception{
  UUID caseId=UUID.randomUUID();int revision=readyToSign(caseId,false);
  payments.put(caseId,PAID);
  // The patient was first meant for room A: held there until the assessment is signed.
  var first=admit(roomA,"TRIAGE",caseId);
  assertNull(first.entryId());
  assertEquals("AWAITING_VITALS",first.state());
  assertEquals(roomA,first.pointId());
  assertEquals(1,openHolds());
  var forRoomA=heldEvents();
  assertEquals(1,forRoomA.size());
  // The nurse signs and sends to room B instead.
  var signed=post(NURSE,caseId,sign(UUID.randomUUID(),revision,roomB));
  expect(signed,200,"\"replay\":false",queuedAt(roomB));
  assertEquals(1,released(roomA,"NOT_NEEDED"));
  assertEquals(1,audited("hold.superseded","replaced by the destination given at signing"));
  assertEquals(1,released(roomB,"QUEUED"));
  assertEquals(0,openHolds());
  assertEquals(1,tickets());
  assertEquals(1,waitingAt(roomB,caseId));
  // The relay hands over room A's old request afterwards: the patient is neither moved back nor queued a second time.
  eligibility.publish(forRoomA.get(0));
  assertEquals(1,tickets());
  assertEquals(1,waitingAt(roomB,caseId));
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_queue_entries WHERE patient_id=? AND revision=1",patient),"the ticket was not touched");
  assertEquals(1,audited("queue.added"));
  assertEquals(0,audited("queue.moved"));
  assertEquals(0,audited("queue.refreshed"));
 }

 @Test void aPatientAlreadyWithADoctorIsSignedButNotSentElsewhere()throws Exception{
  UUID ticket=db.enqueue(nurse,new ConsultationJdbc.NewEntry(patient,roomA,"REGISTRATION",null,null,null,false,null),Instant.now()).entryId();
  db.act(nurse,ticket,"START",1,null,Instant.now());
  assertEquals("IN_CONSULTATION",db.find(ticket).state());
  UUID caseId=UUID.randomUUID();int revision=readyToSign(caseId,false);
  payments.put(caseId,PAID);
  var signed=post(NURSE,caseId,sign(UUID.randomUUID(),revision,roomB));
  // The signature succeeds, and the answer says where the patient is: with the doctor of room A.
  expect(signed,200,"\"revision\":"+(revision+1),"\"replay\":false",queuedAt(roomA));
  assertTrue(stored(caseId).assessedSigned());
  var after=db.find(ticket);
  assertEquals("IN_CONSULTATION",after.state());
  assertEquals(roomA,after.pointId());
  assertEquals(2,after.revision(),"the ticket was not touched");
  assertEquals(1,tickets());
  assertEquals(0,holds(),"nothing is held for a patient who is with a doctor");
  assertEquals(0,heldEvents().size());
 }

 @Test void anotherFacilityCannotSignOrSendThisPatient()throws Exception{
  UUID caseId=UUID.randomUUID();int revision=readyToSign(caseId,false);
  payments.put(caseId,PAID);
  long events=SafetyPgFixture.count("SELECT count(*) FROM medicuria_triage_secure_events_quarantine WHERE case_id=?",caseId);
  // The same command, from the same job in another facility of the hospital group.
  var refused=post(ELSEWHERE,caseId,sign(UUID.randomUUID(),revision,roomA));
  assertAll(
   ()->assertEquals(404,refused.statusCode(),refused.body()),
   ()->assertTrue(refused.body().contains("not_found"),refused.body()),
   ()->assertNotSigned(caseId,revision),
   ()->assertEquals(events,SafetyPgFixture.count("SELECT count(*) FROM medicuria_triage_secure_events_quarantine WHERE case_id=?",caseId)),
   ()->assertEquals(0,tickets()),
   ()->assertEquals(0,holds()),
   ()->assertEquals(0,heldEvents().size()),
   // Nothing was written in the caller's own facility either.
   ()->assertEquals(0,SafetyPgFixture.count("SELECT count(*) FROM consultation_queue_entries WHERE facility_id=?",f.fac2)),
   ()->assertEquals(0,SafetyPgFixture.count("SELECT count(*) FROM consultation_held_requests WHERE facility_id=?",f.fac2)),
   ()->assertEquals(0,SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE facility_id=?",f.fac2)),
   ()->assertEquals(0,SafetyPgFixture.count("SELECT count(*) FROM clinical_outbox WHERE facility_id=?",f.fac2)),
   ()->assertEquals(0,SafetyPgFixture.count("SELECT count(*) FROM medicuria_triage_secure_cases_quarantine WHERE facility_id=?",f.fac2)));
 }

 // ---- Review findings of 2026-12-12, kept as regression tests.

 /**
  * Review finding 1. A request still held from an earlier visit (signed and sent, never paid, case never closed) used to keep the one open hold of
  * the patient and point, so the next visit's request for the same point was not recorded and the nurse was told NONE. A request for another
  * triage case now replaces the old one, which is closed with the reason and audited.
  */
 @Test void aRequestStillHeldFromAnEarlierVisitDoesNotSwallowTheNextVisitsHandoff()throws Exception{
  UUID earlier=UUID.randomUUID();int first=readyToSign(earlier,false);
  expect(post(NURSE,earlier,sign(UUID.randomUUID(),first,roomA)),200,heldAt(roomA,"AWAITING_PAYMENT"));
  // The patient comes back: a new visit, paid, signed and sent to the same room.
  UUID visit=UUID.randomUUID();int second=readyToSign(visit,false);
  payments.put(visit,PAID);
  var signed=post(NURSE,visit,sign(UUID.randomUUID(),second,roomA));
  assertAll(
   ()->expect(signed,200,"\"replay\":false",queuedAt(roomA)),
   ()->assertEquals(1,waitingAt(roomA,visit)),
   ()->assertEquals(1,tickets()),
   // The earlier visit's request was closed as replaced, with an audit row; the new one became the ticket.
   ()->assertEquals(2,holds()),
   ()->assertEquals(0,openHolds()),
   ()->assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_held_requests WHERE patient_id=? AND triage_case_id=? AND release_outcome='NOT_NEEDED'",patient,earlier)),
   ()->assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_held_requests WHERE patient_id=? AND triage_case_id=? AND release_outcome='QUEUED'",patient,visit)),
   ()->assertEquals(1,audited("hold.superseded","replaced by the destination given at signing")));
  // The relay hands over the earlier visit's request afterwards, even paid: it is spent and queues nothing.
  payments.put(earlier,PAID);
  for(var event:heldEvents())eligibility.publish(event);
  assertEquals(1,tickets());
  assertEquals(1,waitingAt(roomA,visit));
  assertEquals(0,audited("queue.refreshed"));
 }

 /** The same when the newer request is made by hand, before the new visit is signed: one open request, the newer one, with its own reason. */
 @Test void aRequestMadeByHandForANewVisitReplacesTheOneHeldForTheEarlierVisit()throws Exception{
  UUID earlier=UUID.randomUUID();int first=readyToSign(earlier,false);
  expect(post(NURSE,earlier,sign(UUID.randomUUID(),first,roomA)),200,heldAt(roomA,"AWAITING_PAYMENT"));
  UUID visit=UUID.randomUUID();readyToSign(visit,false);
  var held=admit(roomA,"TRIAGE",visit);
  assertNull(held.entryId());
  assertEquals("AWAITING_VITALS",held.state());
  assertEquals(2,holds());
  assertEquals(1,openHolds());
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_held_requests WHERE patient_id=? AND triage_case_id=? AND waiting_reason='AWAITING_VITALS' AND released_at IS NULL",patient,visit));
  assertEquals(1,audited("hold.superseded","replaced by a request for another triage case"));
  // Asked again for the same visit and the same reason, the request is kept: no third row, no further audit.
  assertEquals("AWAITING_VITALS",admit(roomA,"TRIAGE",visit).state());
  assertEquals(2,holds());
  assertEquals(2,audited("hold.recorded"));
  assertEquals(1,audited("hold.superseded"));
 }

 /**
  * Review finding 2. The destination used to be recorded before the case was looked up, so a signature for a case that does not exist was refused
  * (404) and still left a held request and its outbox event behind. The request is now written in the transaction that records the signature.
  */
 @Test void aSignatureForACaseThatDoesNotExistLeavesNoRequestBehind()throws Exception{
  var refused=post(NURSE,UUID.randomUUID(),sign(UUID.randomUUID(),6,roomA));
  assertAll(
   ()->expect(refused,404,"not_found"),
   ()->assertEquals(0,tickets()),
   ()->assertEquals(0,holds()),
   ()->assertEquals(0,heldEvents().size()));
 }

 @Test void aSignatureRefusedForAStaleRevisionOrAnAlreadySignedCaseStoresNoRequest()throws Exception{
  UUID caseId=UUID.randomUUID();int revision=readyToSign(caseId,false);
  payments.put(caseId,PAID);
  expect(post(NURSE,caseId,sign(UUID.randomUUID(),revision-1,roomA)),412,"stale_revision");
  assertNotSigned(caseId,revision);
  assertEquals(0,holds());
  assertEquals(0,heldEvents().size());
  assertEquals(0,tickets());
  // Signed once and sent to room A.
  expect(post(NURSE,caseId,sign(UUID.randomUUID(),revision,roomA)),200,queuedAt(roomA));
  // A second signature of the same case, as a new request for room B, is refused and leaves the first as it is.
  expect(post(NURSE,caseId,sign(UUID.randomUUID(),revision+1,roomB)),409,"state_conflict");
  assertEquals(revision+1,stored(caseId).revision());
  assertEquals(1,holds());
  assertEquals(1,heldEvents().size());
  assertEquals(1,tickets());
  assertEquals(1,waitingAt(roomA,caseId));
  assertEquals(0,audited("queue.moved"));
  assertEquals(0,audited("hold.superseded"));
 }

 // ---- A held request that can never clear

 @Test void aRequestHeldForATriageCaseThatDoesNotExistIsClosedOnTheNextCheck()throws Exception{
  var held=admit(roomA,"REGISTRATION",UUID.randomUUID());
  assertNull(held.entryId());
  assertEquals("AWAITING_TRIAGE",held.state());
  assertEquals(1,openHolds());
  var events=heldEvents();
  assertEquals(1,events.size());
  // Returning marks the event done: the relay stops re-checking it.
  eligibility.publish(events.get(0));
  assertEquals(0,openHolds());
  assertEquals(1,released(roomA,"NOT_NEEDED"));
  assertEquals(1,audited("hold.dropped","the triage case does not exist"));
  assertEquals(0,tickets());
 }

 @Test void aRequestHeldForATriageCaseThatWasClosedIsClosedOnTheNextCheck()throws Exception{
  UUID caseId=UUID.randomUUID();int revision=readyToSign(caseId,false);
  expect(post(NURSE,caseId,sign(UUID.randomUUID(),revision,roomA)),200,heldAt(roomA,"AWAITING_PAYMENT"));
  close(caseId,revision+1);
  // Even paid, a closed triage case sends nobody to a doctor.
  payments.put(caseId,PAID);
  eligibility.publish(heldEvents().get(0));
  assertEquals(0,openHolds());
  assertEquals(1,released(roomA,"NOT_NEEDED"));
  assertEquals(1,audited("hold.dropped","the triage case is closed"));
  assertEquals(0,tickets());
 }

 @Test void aRequestThatDoesNotClearIsClosedAsExpiredAfterTheHospitalsHoldPeriod()throws Exception{
  UUID caseId=UUID.randomUUID();int revision=readyToSign(caseId,false);
  expect(post(NURSE,caseId,sign(UUID.randomUUID(),revision,roomA)),200,heldAt(roomA,"AWAITING_PAYMENT"));
  var event=heldEvents().get(0);
  // The hold period is set to one hour here. Within it the request is re-checked and stays pending.
  var withinTheHour=eligibilityLater(Duration.ofMinutes(55),Duration.ofHours(1));
  assertEquals("AWAITING_PAYMENT",assertThrows(ClinicalOutboxDispatcher.Unavailable.class,()->withinTheHour.publish(event)).getMessage());
  assertEquals(1,openHolds());
  assertEquals(0,audited("hold.expired"));
  // After it, the next look closes the request with the reason, and the event is done.
  var afterTheHour=eligibilityLater(Duration.ofMinutes(65),Duration.ofHours(1));
  afterTheHour.publish(event);
  assertEquals(0,openHolds());
  assertEquals(1,released(roomA,"NOT_NEEDED"));
  assertEquals(1,audited("hold.expired","not eligible within the hold period"));
  assertEquals(0,tickets());
  // The payment arrives too late for this request: nothing is queued from it, and the nurse's screen reads that the patient is sent nowhere.
  payments.put(caseId,PAID);
  afterTheHour.publish(event);
  eligibility.publish(event);
  assertEquals(0,tickets());
  assertEquals(1,audited("hold.expired"));
  expect(get(NURSE,caseId,"/handoff"),200,standing(SENT_NOWHERE,null));
  // With the default period (24 hours) a request of that age is still re-checked: sent again and paid, the patient is queued.
  assertEquals(Duration.ofHours(24),ConsultationEligibility.holdPeriod(null));
  assertEquals("WAITING",admit(roomA,"TRIAGE",caseId).state());
  assertEquals(1,waitingAt(roomA,caseId));
  // The period itself is validated: from one hour to thirty days.
  for(Duration refused:List.of(Duration.ofMinutes(59),Duration.ofDays(31)))assertThrows(IllegalArgumentException.class,()->eligibilityLater(Duration.ZERO,refused));
 }

 // ---- The patient's own check-in

 @Test void thePatientsOwnCheckInDoesNotReplaceTheRequestHeldWhereTheNurseSentThem()throws Exception{
  UUID caseId=UUID.randomUUID();int revision=readyToSign(caseId,false);
  expect(post(NURSE,caseId,sign(UUID.randomUUID(),revision,roomA)),200,heldAt(roomA,"AWAITING_PAYMENT"));
  // The patient scans the door code of room B.
  var scanned=admit(roomB,"SCAN",null);
  assertNull(scanned.entryId());
  assertFalse(scanned.created());
  assertFalse(scanned.moved());
  assertEquals("AWAITING_PAYMENT",scanned.state());
  assertEquals(roomA,scanned.pointId(),"the answer names the point the patient is expected at");
  assertEquals(1,holds());
  assertEquals(1,openHolds());
  assertEquals(0,audited("hold.superseded"));
  // Once paid the patient appears in room A's queue, and a scan at room B's door still moves nobody.
  payments.put(caseId,PAID);
  eligibility.publish(heldEvents().get(0));
  assertEquals(1,waitingAt(roomA,caseId));
  var again=admit(roomB,"SCAN",null);
  assertEquals(roomA,again.pointId());
  assertEquals("WAITING",again.state());
  assertFalse(again.created());
  assertFalse(again.moved());
  assertEquals(1,tickets());
  assertEquals(1,waitingAt(roomA,caseId));
  assertEquals(0,audited("queue.moved"));
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_queue_entries WHERE patient_id=? AND revision=1",patient),"the ticket was not touched");
  // Staff sending by hand still moves the patient.
  var byHand=admit(roomB,"TRIAGE",caseId);
  assertTrue(byHand.moved());
  assertEquals(roomB,byHand.pointId());
  assertEquals(1,waitingAt(roomB,caseId));
  assertEquals(1,audited("queue.moved"));
 }

 // ---- Where the patient stands, read again (GET .../cases/{caseId}/handoff)

 @Test void theHandoffIsReadAgainAfterAReloadAndReadingChangesNothing()throws Exception{
  UUID caseId=UUID.randomUUID();int revision=readyToSign(caseId,false);
  // Before the signature the patient is sent nowhere.
  expect(get(NURSE,caseId,"/handoff"),200,standing(SENT_NOWHERE,null));
  // Signed and sent, not yet paid: held for payment at room A.
  expect(post(NURSE,caseId,sign(UUID.randomUUID(),revision,roomA)),200,heldAt(roomA,"AWAITING_PAYMENT"));
  String held=footprint(caseId);
  expect(get(NURSE,caseId,"/handoff"),200,standing(heldAt(roomA,"AWAITING_PAYMENT"),null));
  expect(get(NURSE,caseId,"/handoff"),200,standing(heldAt(roomA,"AWAITING_PAYMENT"),null));
  assertEquals(held,footprint(caseId),"reading queued, released and wrote nothing");
  // The payment clears. The read still queues nobody itself: that is the relay's work.
  payments.put(caseId,PAID);
  expect(get(NURSE,caseId,"/handoff"),200,"\"outcome\":\"HELD\"","\"ticketState\":null");
  assertEquals(held,footprint(caseId),"a read never queues the patient");
  // The relay queues the patient: waiting, then called, then with the doctor.
  eligibility.publish(heldEvents().get(0));
  expect(get(NURSE,caseId,"/handoff"),200,standing(queuedAt(roomA),"WAITING"));
  UUID ticket=db.liveFor(patient).orElseThrow().entryId();
  db.act(nurse,ticket,"CALL",1,null,Instant.now());
  expect(get(NURSE,caseId,"/handoff"),200,standing(queuedAt(roomA),"CALLED"));
  db.act(nurse,ticket,"START",2,null,Instant.now());
  String started=footprint(caseId);
  expect(get(NURSE,caseId,"/handoff"),200,standing(queuedAt(roomA),"IN_CONSULTATION"));
  assertEquals(started,footprint(caseId));
  assertEquals(3,db.find(ticket).revision());
  // The consultation ends: no live ticket, nothing held, and the read says a doctor has seen this case. It is not "sent nowhere":
  // the nurse's list of signed patients must not offer to send a patient the doctor has finished with.
  db.act(nurse,ticket,"COMPLETE",3,null,Instant.now());
  String finished=footprint(caseId);
  expect(get(NURSE,caseId,"/handoff"),200,standing(consultedAt(roomA),null));
  assertEquals(finished,footprint(caseId));
  // Only for the case the doctor saw: another triage case of the same patient has not been seen.
  assertEquals("NONE",eligibility.handoff(nurse,patient,UUID.randomUUID()).outcome());
  assertEquals("NONE",eligibility.handoff(nurse,patient,null).outcome());
  // A request held for the next visit is reported for that visit, and the finished case still reads as seen.
  UUID next=UUID.randomUUID();
  readyToSign(next,false);
  assertNull(admit(roomB,"TRIAGE",next).entryId());
  assertEquals("HELD",eligibility.handoff(nurse,patient,next).outcome());
  assertEquals("CONSULTED",eligibility.handoff(nurse,patient,caseId).outcome());
 }

 @Test void theHandoffAndTheAssessmentAreReadOnlyByThoseWhoMayReadTheCase()throws Exception{
  UUID caseId=UUID.randomUUID();int revision=readyToSign(caseId,false);
  expect(post(NURSE,caseId,sign(UUID.randomUUID(),revision,roomA)),200,heldAt(roomA,"AWAITING_PAYMENT"));
  String before=footprint(caseId);
  for(String part:List.of("/handoff","/assessment")){
   expect(get(NURSE,caseId,part),200);
   // The same job in another facility of the hospital group; a nurse of this facility without the patient in her care; a job without
   // the permission to read triage; a case that does not exist. All are answered alike.
   expect(get(ELSEWHERE,caseId,part),404,"not_found");
   expect(get(STRANGER,caseId,part),404,"not_found");
   expect(get(NO_READ,caseId,part),404,"not_found");
   expect(get(NURSE,UUID.randomUUID(),part),404,"not_found");
   // Without a session.
   assertEquals(401,client.send(HttpRequest.newBuilder(URI.create(base+"/api/v1/triage/patients/"+patient+"/cases/"+caseId+part)).GET().build(),HttpResponse.BodyHandlers.ofString()).statusCode());
   // Nothing of the patient is in a refusal.
   assertFalse(get(STRANGER,caseId,part).body().contains(roomA.toString()));
  }
  assertEquals(before,footprint(caseId));
  assertEquals(0,SafetyPgFixture.count("SELECT count(*) FROM consultation_held_requests WHERE facility_id=?",f.fac2));
  assertEquals(0,SafetyPgFixture.count("SELECT count(*) FROM clinical_outbox WHERE facility_id=?",f.fac2));
 }

 // ---- What was saved for the case, read again (GET .../cases/{caseId}/assessment)

 @Test void whatWasSavedForACaseIsReadBackWithEveryMeasurementAndItsCorrection()throws Exception{
  UUID caseId=UUID.randomUUID();
  int r=coordinator.arrive(nurse,proof(nurse),scope(caseId),command(0),null).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.text("ARRIVAL_REASON","Synthetic arrival reason"));
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.reference("QUEUE_ENQUEUE",station));
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.text("FIRST_LOOK","NO_EMERGENCY_SIGNS"));
  payments.put(caseId,PAID);
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.simple("QUEUE_CALL"));
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.simple("ASSESSMENT_BEGIN"));
  UUID first=UUID.randomUUID(),correction=UUID.randomUUID();
  Instant measured=Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MICROS);
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.observation("OBSERVATION_RECORD",new TriageCase.Observation(first,"pulse","72","/min",measured,nurse.actorId(),null)));
  Instant corrected=measured.plus(1,java.time.temporal.ChronoUnit.MILLIS);
  Thread.sleep(5);
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.observation("OBSERVATION_CORRECTION",new TriageCase.Observation(correction,"pulse","76","/min",corrected,nurse.actorId(),first)));
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.text("ASSESSMENT_NARRATIVE","Synthetic narrative"));
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.text("MEASUREMENT_DECLINED","temperature"));
  // Every measurement as saved, oldest first: the corrected one stays readable, and each names the other. recordedBy is the staff id as stored.
  String original="{\"id\":\""+first+"\",\"code\":\"pulse\",\"value\":\"72\",\"unit\":\"/min\",\"takenAt\":\""+measured+"\",\"recordedBy\":\""+nurse.actorId()+"\",\"replaces\":null,\"replacedBy\":\""+correction+"\"}";
  String replacement="{\"id\":\""+correction+"\",\"code\":\"pulse\",\"value\":\"76\",\"unit\":\"/min\",\"takenAt\":\""+corrected+"\",\"recordedBy\":\""+nurse.actorId()+"\",\"replaces\":\""+first+"\",\"replacedBy\":null}";
  String before=footprint(caseId);
  var saved=get(NURSE,caseId,"/assessment");
  expect(saved,200,
   "\"caseId\":\""+caseId+"\",\"patientId\":\""+patient+"\",\"stage\":\"ASSESSING\",\"revision\":"+r+",\"signed\":false,\"arrivalReason\":\"Synthetic arrival reason\",\"narrative\":\"Synthetic narrative\",\"addenda\":[]",
   "\"declinedMeasurements\":[{\"code\":\"temperature\",\"reason\":\"Synthetic rationale\"}]",
   "\"observations\":["+original+","+replacement+"]");
  assertEquals(before,footprint(caseId),"reading changed no row, revision or outbox entry");
  assertEquals(0,tickets());
  assertEquals(0,holds());
  // Signed, with a text added afterwards: the same record, now signed, with the addendum.
  expect(post(NURSE,caseId,sign(UUID.randomUUID(),r,null)),200,"\"revision\":"+(r+1));
  int after=step(caseId,r+1,TriageAuthenticatedCommandGateway.Input.text("ASSESSMENT_ADDENDUM","Synthetic addendum"));
  expect(get(NURSE,caseId,"/assessment"),200,"\"stage\":\"ASSESSED\",\"revision\":"+after+",\"signed\":true","\"addenda\":[\"Synthetic addendum\"]","\"observations\":["+original+","+replacement+"]");
 }
}
