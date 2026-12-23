package org.medicuria.triage;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.junit.jupiter.api.*;
import org.medicuria.safety.SafetyPgFixture;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** Emergency case events (V710 + R710) on the restricted runtime role with FORCE ROW LEVEL SECURITY. All identities and patients are synthetic. */
final class EmergencyCaseEventsPgIntegrationTest {
 private final SafetyPgFixture f=new SafetyPgFixture();
 private TrustedAccessContext staff,other;
 private EmergencyCaseEvents events,otherEvents;
 private UUID patient,caseId;
 private final Instant start=Instant.now().minusSeconds(600).truncatedTo(ChronoUnit.MILLIS);

 @BeforeEach void setup() throws Exception {
  Assumptions.assumeTrue(SafetyPgFixture.enabled());
  f.base();
  patient=f.patient();caseId=UUID.randomUUID();
  staff=SafetyPgFixture.seeing(f.who(Set.of("triage:read","triage:assess")),patient);
  events=new EmergencyCaseEvents(()->f.scoped(staff).open());
  other=f.who(f.tenant2,f.fac3,Set.of("triage:read","triage:assess"));
  otherEvents=new EmergencyCaseEvents(()->f.scoped(other).open());
 }

 @Test void eventsAreRecordedOnceAuditedAndFoldedIntoTheBoard() throws Exception {
  UUID cmd=UUID.randomUUID();
  var first=events.record(staff,cmd,caseId,patient,"ARRIVAL_MODE","AMBULANCE",null,start);
  var replay=events.record(staff,cmd,caseId,patient,"ARRIVAL_MODE","AMBULANCE",null,start.plusSeconds(5));
  assertFalse(first.replayed());assertTrue(replay.replayed());assertEquals(first.event().eventId(),replay.event().eventId());
  assertThrows(ConsultationJdbc.Refused.class,()->events.record(staff,cmd,caseId,patient,"ARRIVAL_MODE","WALK_IN",null,start));
  events.record(staff,UUID.randomUUID(),caseId,patient,"STAGE","OBSERVATION",null,start.plusSeconds(10));
  events.record(staff,UUID.randomUUID(),caseId,patient,"OBS_BED","OBS 2",null,start.plusSeconds(20));
  events.record(staff,UUID.randomUUID(),caseId,patient,"OBS_REVIEW",null,"Stable, reassess in 2 hours",start.plusSeconds(30));
  var board=events.board(start.minusSeconds(60),ids->Map.of(patient,"FEMALE"));
  assertEquals(1,board.observationBedsInUse());assertEquals(Map.of("AMBULANCE",1),board.arrivalsByMode());
  events.record(staff,UUID.randomUUID(),caseId,patient,"OUTCOME","DECEASED","Confirmed by the doctor on duty",start.plusSeconds(40));
  // Once the case has its outcome only documents (and a corrected outcome) are added.
  assertThrows(ConsultationJdbc.Refused.class,()->events.record(staff,UUID.randomUUID(),caseId,patient,"STAGE","TREATMENT",null,start.plusSeconds(50)));
  events.record(staff,UUID.randomUUID(),caseId,patient,"DOCUMENT",null,"Death notification form",start.plusSeconds(60));
  board=events.board(start.minusSeconds(60),ids->Map.of(patient,"FEMALE"));
  assertEquals(0,board.observationBedsInUse());assertEquals(1,board.deaths().size());
  assertEquals(Map.of("DECEASED",Map.of("FEMALE",1)),board.outcomesBySex());
  assertEquals(6,events.history(caseId).size());
  assertEquals(6,SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE subject_id=? AND action LIKE 'emergency.case.%'",caseId));
  assertEquals(6,SafetyPgFixture.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_type='emergency_case_event' AND correlation_id=?",caseId));
  assertEquals(0,SafetyPgFixture.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_type='emergency_case_event' AND correlation_id=? AND payload::text ~* 'stable|notification'",caseId));
 }

 @Test void theTableIsAppendOnlyAndInvalidValuesAreRefused() throws Exception {
  events.record(staff,UUID.randomUUID(),caseId,patient,"STAGE","TREATMENT",null,start);
  assertThrows(IllegalArgumentException.class,()->events.record(staff,UUID.randomUUID(),caseId,patient,"STAGE","WAITING",null,start));
  assertThrows(IllegalArgumentException.class,()->events.record(staff,UUID.randomUUID(),caseId,patient,"OBS_REVIEW",null," ",start));
  assertThrows(IllegalArgumentException.class,()->events.record(staff,UUID.randomUUID(),caseId,patient,"OUTCOME","HOME",null,start));
  assertThrows(Exception.class,()->{try(var c=f.scoped(staff).open();var s=c.createStatement()){s.executeUpdate("UPDATE emergency_case_events SET code='LEAVING'");c.commit();}});
  assertThrows(Exception.class,()->{try(var c=f.scoped(staff).open();var s=c.createStatement()){s.executeUpdate("DELETE FROM emergency_case_events");c.commit();}});
  assertEquals(1,events.history(caseId).size());
 }

 @Test void aPoliceCaseIsMarkedAlsoAfterTheOutcome() throws Exception {
  events.record(staff,UUID.randomUUID(),caseId,patient,"OUTCOME","DISCHARGED",null,start);
  events.record(staff,UUID.randomUUID(),caseId,patient,"POLICE_CASE","PV 12/2026","Police request received",start.plusSeconds(10));
  events.record(staff,UUID.randomUUID(),caseId,patient,"POLICE_CASE",null,"Injury certificate given",start.plusSeconds(20));
  assertThrows(ConsultationJdbc.Refused.class,()->events.record(staff,UUID.randomUUID(),caseId,patient,"CARE_NOTE",null,"Late note",start.plusSeconds(30)));
  assertEquals(List.of("PV 12/2026"),events.history(caseId).stream().filter(e->"POLICE_CASE".equals(e.kind())&&e.code()!=null).map(EmergencyCaseEvents.Event::code).toList());
 }

 @Test void anotherFacilitySeesNothing() throws Exception {
  events.record(staff,UUID.randomUUID(),caseId,patient,"STAGE","TREATMENT",null,start);
  assertTrue(otherEvents.history(caseId).isEmpty());
  assertTrue(otherEvents.board(start.minusSeconds(60),ids->Map.of()).cases().isEmpty());
 }
}
