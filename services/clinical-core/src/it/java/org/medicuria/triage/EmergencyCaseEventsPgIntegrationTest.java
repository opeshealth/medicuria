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
  // The mode of an arrival is counted from the intake tables, once for each arrival; the event of the same name is not counted again.
  assertEquals(Map.of(),events.board(start.minusSeconds(60),ids->Map.of(patient,"FEMALE")).arrivalsByMode());
  try(var c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"INSERT INTO m03_emergency_known_arrivals (tenant_id,facility_id,case_id,patient_id,arrival_mode,recorded_by,recorded_at) VALUES (?,?,?,?,?,?,?)",
    f.tenant,f.fac,caseId,patient,"AMBULANCE",staff.actorId(),java.sql.Timestamp.from(start));
  }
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

 /** The person who came with the patient is read back with the case, as written; another hospital and another case see nobody. */
 @Test void thePersonWhoCameWithThePatientIsReadBack() throws Exception {
  assertTrue(events.companion(caseId).isEmpty());
  try(var c=SafetyPgFixture.admin()){SafetyPgFixture.exec(c,"INSERT INTO m03_emergency_intake_companions(tenant_id,facility_id,case_id,patient_id,companion_name,relationship,phone,recorded_by,recorded_at) VALUES(?,?,?,?,'Synthetic Companion','Sister',NULL,?,now())",
   staff.tenantId(),staff.facilityId(),caseId,patient,staff.actorId());}
  assertEquals(new EmergencyCaseEvents.Companion(patient,"Synthetic Companion","Sister",null),events.companion(caseId).orElseThrow());
  assertTrue(otherEvents.companion(caseId).isEmpty());assertTrue(events.companion(UUID.randomUUID()).isEmpty());
 }

 /** A bed is held only while its patient is under observation: going to treatment frees it, staying keeps it. */
 @Test void anObservationBedIsFreeAgainWhenThePatientLeavesIt() throws Exception {
  UUID next=UUID.randomUUID();
  events.record(staff,UUID.randomUUID(),caseId,patient,"STAGE","OBSERVATION",null,start);
  events.record(staff,UUID.randomUUID(),caseId,patient,"OBS_BED","OBS 2",null,start.plusSeconds(1));
  assertEquals("bed_in_use",assertThrows(ConsultationJdbc.Refused.class,()->events.record(staff,UUID.randomUUID(),next,patient,"OBS_BED","OBS 2",null,start.plusSeconds(2))).code());
  events.record(staff,UUID.randomUUID(),caseId,patient,"STAGE","TREATMENT",null,start.plusSeconds(3));
  assertFalse(events.record(staff,UUID.randomUUID(),next,patient,"OBS_BED","OBS 2",null,start.plusSeconds(4)).replayed());
 }

 private String mark() throws Exception {return SafetyPgFixture.str("SELECT string_agg(state||':'||source,',' ORDER BY revision) FROM patient_death_marks WHERE patient_id=?",patient);}
 /** V1393: the corrected outcome of the case lifts the mark and keeps its record; a death recorded elsewhere is never lifted by it. */
 @Test void aCorrectedEmergencyDeathLiftsTheMark() throws Exception {
  events.record(staff,UUID.randomUUID(),caseId,patient,"OUTCOME","DECEASED",null,start);
  events.stay(new org.medicuria.facility.api.StayEnding(){@Override public void stopMedicines(java.sql.Connection c,TrustedAccessContext a,UUID cmd,UUID who,UUID encounter,boolean death,Instant at){}})
   .record(staff,UUID.randomUUID(),caseId,patient,"OUTCOME_CONFIRMED","DECEASED",null,start.plusSeconds(5));
  assertEquals("DECEASED:EMERGENCY_OUTCOME",mark());
  UUID corrected=UUID.randomUUID();
  events.record(staff,corrected,caseId,patient,"OUTCOME","TRANSFERRED",null,start.plusSeconds(20));
  events.record(staff,corrected,caseId,patient,"OUTCOME","TRANSFERRED",null,start.plusSeconds(20));
  assertEquals("DECEASED:EMERGENCY_OUTCOME,CORRECTED:EMERGENCY_OUTCOME",mark());
  assertEquals("Emergency outcome corrected: TRANSFERRED "+staff.actorId(),SafetyPgFixture.str("SELECT reason||' '||recorded_by FROM patient_death_marks WHERE patient_id=? AND state='CORRECTED'",patient));
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM safety_command_audit WHERE patient_id=? AND operation='patient.death_mark_corrected'",patient));
 }
 @Test void aDeathOfTheRecordsOfficeIsNotLiftedByTheEmergency() throws Exception {
  events.record(staff,UUID.randomUUID(),caseId,patient,"OUTCOME","DISCHARGED",null,start);
  try(var c=SafetyPgFixture.admin()){SafetyPgFixture.exec(c,"INSERT INTO patient_death_marks (tenant_id,facility_id,patient_id,revision,state,source,source_id,reason,occurred_at,recorded_by,recorded_at) VALUES (?,?,?,1,'DECEASED','RECORDS',gen_random_uuid(),'Synthetic',now(),gen_random_uuid(),now())",staff.tenantId(),staff.facilityId(),patient);}
  events.record(staff,UUID.randomUUID(),caseId,patient,"OUTCOME","TRANSFERRED",null,start.plusSeconds(20));
  assertEquals("DECEASED:RECORDS",mark());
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

 /** REC-14 with REG-01: the timeline reads every emergency event of the patient, also those of a record merged into it, newest first. */
 @Test void theTimelineReadsTheEventsOfThePatientAndOfAMergedRecord() throws Exception {
  UUID kept=f.patient();
  events.record(staff,UUID.randomUUID(),caseId,patient,"ARRIVAL_MODE","AMBULANCE",null,start);
  events.record(staff,UUID.randomUUID(),caseId,patient,"STAGE","TREATMENT",null,start.plusSeconds(5));
  assertEquals(List.of("STAGE","ARRIVAL_MODE"),events.ofPatient(staff,patient).stream().map(EmergencyCaseEvents.Event::kind).toList());
  assertTrue(events.ofPatient(staff,kept).isEmpty());
  try(var c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"SET session_replication_role = replica");
   SafetyPgFixture.exec(c,"UPDATE patient_master_index SET identity_status='MERGED', merged_into_patient_id=?, revision=revision+1 WHERE patient_id=?",kept,patient);
  }
  assertEquals(2,events.ofPatient(staff,kept).size());
  assertTrue(otherEvents.ofPatient(other,kept).isEmpty());
 }
 @Test void anotherFacilitySeesNothing() throws Exception {
  events.record(staff,UUID.randomUUID(),caseId,patient,"STAGE","TREATMENT",null,start);
  assertTrue(otherEvents.history(caseId).isEmpty());
  assertTrue(otherEvents.board(start.minusSeconds(60),ids->Map.of()).cases().isEmpty());
 }
}
