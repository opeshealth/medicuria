package org.medicuria.triage;

import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.*;
import org.medicuria.safety.SafetyPgFixture;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedClinicalAccessEvidence;
import org.postgresql.ds.PGSimpleDataSource;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Found on the emptied demo on 22 December 2026: reception added a walk-in, the arrival waited for triage, and no triage list showed the patient
 * because the lists hold triage cases only. The arrivals read must name the arrivals nobody has opened a triage case for. Real PostgreSQL as the
 * restricted runtime role; synthetic identities only.
 */
final class ArrivalAwaitingTriagePgIntegrationTest {
 private static final LocalDate DAY=LocalDate.of(2026,12,22);
 private static final SecretKey KEY=new SecretKeySpec(new byte[32],"AES");
 private static final TriageJdbcPersistence.KeyResolver KEYS=new TriageJdbcPersistence.KeyResolver(){
  public SecretKey activeKey(){return KEY;} public SecretKey resolve(String id){return KEY;} public String activeId(){return "kms-dev-test-01";}};
 private final SafetyPgFixture f=new SafetyPgFixture();
 private UUID point,otherPoint,patient;
 private TrustedAccessContext nurse,manager;
 private ConsultationArrivals arrivals;

 @BeforeEach void setup() throws Exception {
  Assumptions.assumeTrue(SafetyPgFixture.enabled());
  f.base();
  patient=f.patient();
  manager=f.who(Set.of("consultation:manage"));
  var points=new ConsultationJdbc(f.scoped(manager));
  point=points.create(manager,UUID.randomUUID(),"OPDA","Consultation A","Consultation A","",Instant.now()).pointId();
  otherPoint=points.create(manager,UUID.randomUUID(),"OPDB","Consultation B","Consultation B","",Instant.now()).pointId();
  nurse=SafetyPgFixture.seeing(f.who(Set.of("triage:intake","triage:queue","triage:read","triage:assess","triage:sign")),patient);
  arrivals=new ConsultationArrivals(f.scoped(nurse));
 }
 private UUID walkIn(Instant at,UUID where){
  return arrivals.record(nurse,new ConsultationArrivals.NewArrival(UUID.randomUUID(),where,"TRIAGE",patient,null,null,"en",List.of()),DAY,at).arrivalId();
 }
 /** Opens a triage case the way POST .../cases/{caseId}/intake does. */
 private void openCase(UUID caseId) throws Exception {
  var source=new PGSimpleDataSource();
  source.setUrl(SafetyPgFixture.env("MEDICURIA_CC_TEST_JDBC_URL"));source.setUser(SafetyPgFixture.env("MEDICURIA_CC_TEST_DB_USER"));source.setPassword(SafetyPgFixture.env("MEDICURIA_CC_TEST_DB_PASSWORD"));
  Instant n=Instant.now();
  var proof=new TrustedClinicalAccessEvidence(nurse.tenantId(),nurse.facilityId(),nurse.actorId(),patient,n.minusSeconds(600),n.plusSeconds(600),true,true,true,true,true,true,true,nurse.capabilities());
  new TriageCommandCoordinator(new TriageJdbcPersistence(source,KEYS),TestPatientGates.ALLOW_ALL)
   .arrive(nurse,proof,new TriagePersistencePort.Scope(f.tenant,f.fac,patient,caseId),new TriageCommand(UUID.randomUUID(),nurse.actorId(),Instant.now(),0,"Synthetic rationale"),null);
 }

 /** Two colleagues each made an arrival for the same person and confirm it at the same moment: one ticket stays, the other is refused. */
 @Test void twoArrivalsOfOnePersonConfirmedTogetherLeaveOneTicket() throws Exception {
  var tickets=new ArrayList<UUID>();
  for(int i=0;i<2;i++)tickets.add(arrivals.record(nurse,new ConsultationArrivals.NewArrival(UUID.randomUUID(),point,"TRIAGE",null,"SYNTHETIC PERSON",null,"en",List.of()),DAY,Instant.now()).arrivalId());
  var start=new java.util.concurrent.CountDownLatch(1);var answers=new ArrayList<java.util.concurrent.Future<String>>();
  try(var pool=java.util.concurrent.Executors.newFixedThreadPool(2)){
   for(UUID ticket:tickets)answers.add(pool.submit(()->{start.await();
    try{arrivals.identify(nurse,ticket,1,patient,"NEW_PROBLEM","SEND_TO_CASHIER",null,Instant.now());return "ok";}catch(ConsultationJdbc.Refused refused){return refused.getMessage();}}));
   start.countDown();
   var said=new ArrayList<String>();for(var f:answers)said.add(f.get());
   assertEquals(1,Collections.frequency(said,"ok"),said.toString());
  }
  assertEquals(1,arrivals.awaitingTriage(DAY,null).size());
 }
 @Test void aWalkInWaitsForTriageUntilACaseIsOpenedForIt() throws Exception {
  UUID arrival=walkIn(Instant.now().minusSeconds(120),point);
  assertEquals(Set.of(arrival),arrivals.awaitingTriage(DAY,null),"before the gate has answered");
  arrivals.admitted(nurse,arrival,"AWAITING_TRIAGE",null,Instant.now());
  assertEquals(Set.of(arrival),arrivals.awaitingTriage(DAY,null));
  assertEquals(Set.of(arrival),arrivals.awaitingTriage(DAY,point));
  assertEquals(Set.of(),arrivals.awaitingTriage(DAY,otherPoint));
  assertEquals(Set.of(),arrivals.awaitingTriage(DAY.plusDays(1),null));
  openCase(arrival);
  assertEquals(Set.of(),arrivals.awaitingTriage(DAY,null),"the triage queue lists the case from now on");
 }

 /** A returning patient whose earlier case was never closed must not disappear. */
 @Test void aCaseLeftOpenFromAnEarlierVisitDoesNotHideTheNewArrival() throws Exception {
  openCase(UUID.randomUUID());
  UUID arrival=walkIn(Instant.now().plusSeconds(120),point);
  assertEquals(Set.of(arrival),arrivals.awaitingTriage(DAY,null));
 }

 /** The stored admission stays AWAITING_TRIAGE when the nurse sends the patient to another point: the ticket there ends the wait. */
 @Test void aTicketAtAnotherPointEndsTheWait() throws Exception {
  UUID arrival=walkIn(Instant.now().minusSeconds(120),point);
  arrivals.admitted(nurse,arrival,"AWAITING_TRIAGE",null,Instant.now());
  Instant at=Instant.now();
  try(var c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"INSERT INTO consultation_queue_entries(tenant_id,facility_id,entry_id,patient_id,point_id,source,state,emergency,queued_at,created_by,updated_by,updated_at) VALUES(?,?,?,?,?,'TRIAGE','WAITING',false,?,?,?,?)",
    f.tenant,f.fac,UUID.randomUUID(),patient,otherPoint,java.sql.Timestamp.from(at),nurse.actorId(),nurse.actorId(),java.sql.Timestamp.from(at));
  }
  assertEquals(Set.of(),arrivals.awaitingTriage(DAY,null));
 }

/** A ticket as the consultation queue stores it; {@code ended} with the reason of a move closes it. */
 private void ticket(UUID where,Instant queued,Instant ended) throws Exception {
  try(var c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"INSERT INTO consultation_queue_entries(tenant_id,facility_id,entry_id,patient_id,point_id,source,state,emergency,queued_at,ended_at,end_reason,created_by,updated_by,updated_at) VALUES(?,?,?,?,?,'TRIAGE',?,false,?,?,?,?,?,?)",
    f.tenant,f.fac,UUID.randomUUID(),patient,where,ended==null?"WAITING":"REMOVED",java.sql.Timestamp.from(queued),ended==null?null:java.sql.Timestamp.from(ended),
    ended==null?null:ConsultationJdbc.MOVED,nurse.actorId(),nurse.actorId(),java.sql.Timestamp.from(ended==null?queued:ended));
  }
 }
 private String shown(UUID arrival){return arrivals.day(DAY,null,10).stream().filter(x->x.arrivalId().equals(arrival)).findFirst().orElseThrow().queueState();}
 /** Found on the demonstration hospital, 23 December 2026: moved on, the patient stayed "Waiting" at the first point. */
 @Test void aPatientMovedToAnotherPointIsNotWaitingAtTheFirst() throws Exception {
  Instant came=Instant.now().minusSeconds(900);
  UUID arrival=walkIn(came,point);
  ticket(point,came.plusSeconds(60),came.plusSeconds(300));ticket(otherPoint,came.plusSeconds(60),null);
  assertEquals("REMOVED",shown(arrival));
 }
 /** The moved ticket keeps its place in time, which can be before the arrival it now serves. */
 @Test void aMovedTicketWithAnEarlierWaitingTimeStillEndsTheWaitOfTheNewArrival() throws Exception {
  Instant start=Instant.now().minusSeconds(900);
  ticket(otherPoint,start,start.plusSeconds(300));
  UUID arrival=walkIn(start.plusSeconds(200),point);
  ticket(point,start,null);
  assertEquals("WAITING",shown(arrival));assertEquals(Set.of(),arrivals.awaitingTriage(DAY,null));
 }
 /** There and back: the open ticket is the patient's place now, not the one that was closed by the first move. */
 @Test void aPatientMovedAwayAndBackIsWaitingAgain() throws Exception {
  Instant came=Instant.now().minusSeconds(900),queued=came.plusSeconds(60);
  UUID arrival=walkIn(came,point);
  ticket(point,queued,came.plusSeconds(300));ticket(otherPoint,queued,came.plusSeconds(500));ticket(point,queued,null);
  assertEquals("WAITING",shown(arrival));
 }

 /** The patient left before triage was signed: no list waits for the person, and coming back the same day gives a new number. */
 @Test void aPatientWhoLeftBeforeTriageDoesNotComeBackOnTheList() throws Exception {
  Instant came=Instant.now().minusSeconds(600);
  UUID arrival=walkIn(came,point);
  arrivals.admitted(nurse,arrival,"AWAITING_TRIAGE",null,came);
  try(var c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"INSERT INTO consultation_held_requests(tenant_id,facility_id,hold_id,patient_id,point_id,source,waiting_reason,held_by,held_at) VALUES(?,?,?,?,?,'REGISTRATION','AWAITING_TRIAGE',?,?)",
    f.tenant,f.fac,UUID.randomUUID(),patient,point,nurse.actorId(),java.sql.Timestamp.from(came));
  }
  assertEquals(Set.of(arrival),arrivals.awaitingTriage(DAY,null));
  // the case an arrival opens has the arrival's id
  var events=new EmergencyCaseEvents(f.scoped(nurse)::open);
  events.record(nurse,UUID.randomUUID(),arrival,patient,"OUTCOME","LEFT_UNSEEN",null,came.plusSeconds(300));
  assertEquals(Set.of(arrival),arrivals.awaitingTriage(DAY,null),"not confirmed yet");
  events.record(nurse,UUID.randomUUID(),arrival,patient,"OUTCOME_CONFIRMED","LEFT_UNSEEN",null,came.plusSeconds(400));
  assertEquals(Set.of(),arrivals.awaitingTriage(DAY,null));
  assertEquals("REMOVED",arrivals.find(arrival).queueState());
  assertEquals(0,SafetyPgFixture.count("SELECT count(*) FROM consultation_held_requests WHERE patient_id=? AND released_at IS NULL",patient));
  assertEquals(List.of(),arrivals.dayAndOpen(DAY.plusDays(1),came.minusSeconds(60),null,10),"nor on the next day");
  UUID again=walkIn(Instant.now(),point);
  assertNotEquals(arrival,again);
  assertEquals(Set.of(again),arrivals.awaitingTriage(DAY,null));
 }
 /** An outcome of the earlier visit that is confirmed late never hides the patient who came back meanwhile. */
 @Test void aLateConfirmationLeavesTheNewArrivalAlone() throws Exception {
  Instant came=Instant.now().minusSeconds(600);
  UUID first=walkIn(came,point);
  var events=new EmergencyCaseEvents(f.scoped(nurse)::open);
  events.record(nurse,UUID.randomUUID(),first,patient,"OUTCOME","LEFT_UNSEEN",null,came.plusSeconds(60));
  UUID back=walkIn(came.plusSeconds(300),otherPoint);
  events.record(nurse,UUID.randomUUID(),first,patient,"OUTCOME_CONFIRMED","LEFT_UNSEEN",null,came.plusSeconds(400));
  assertEquals(Set.of(back),arrivals.awaitingTriage(DAY,null));
 }

 @Test void aCancelledOrUnidentifiedArrivalAndAnotherHospitalAreNotListed() throws Exception {
  UUID arrival=walkIn(Instant.now().minusSeconds(120),point);
  arrivals.record(nurse,new ConsultationArrivals.NewArrival(UUID.randomUUID(),point,"GATE",null,"Synthetic Gate Name",null,"en",List.of()),DAY,Instant.now());
  assertEquals(Set.of(arrival),arrivals.awaitingTriage(DAY,null),"a person not identified yet has no patient file to triage");
  var elsewhere=f.who(f.tenant,f.fac2,Set.of("triage:intake"));
  assertEquals(Set.of(),new ConsultationArrivals(f.scoped(elsewhere)).awaitingTriage(DAY,null));
  arrivals.cancel(nurse,arrival,1,"synthetic left",Instant.now());
  assertEquals(Set.of(),arrivals.awaitingTriage(DAY,null));
 }
}
