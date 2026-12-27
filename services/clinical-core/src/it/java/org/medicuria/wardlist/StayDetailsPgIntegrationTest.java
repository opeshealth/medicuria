package org.medicuria.wardlist;

import java.sql.*;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.junit.jupiter.api.*;
import org.medicuria.safety.SafetyPgFixture;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/**
 * V820/R820 stay details, V821/R821 ward settings and V822/R822 discharge plan lines on the restricted runtime role with FORCE ROW LEVEL
 * SECURITY: idempotent replay, stale revision, append-only, outbox in the same transaction, facility isolation, the prescriber rule for the
 * resuscitation status (Java and database) and the two-person rule for ward settings (Java and database). Synthetic identities only.
 */
final class StayDetailsPgIntegrationTest {
 private final SafetyPgFixture f=new SafetyPgFixture();
 private UUID patient;
 private final UUID encounter=UUID.randomUUID();
 private final Instant now=Instant.now().minusSeconds(60).truncatedTo(ChronoUnit.MILLIS);
 private interface SqlWork<T>{T run(Connection c) throws Exception;}
 private <T> T tx(TrustedAccessContext a,SqlWork<T> w) throws Exception {
  try(Connection c=f.scoped(a).open()){try{T out=w.run(c);c.commit();return out;}catch(Exception e){c.rollback();throw e;}}
 }
 @BeforeEach void setup() throws Exception {
  Assumptions.assumeTrue(SafetyPgFixture.enabled());
  f.base();patient=f.patient();
 }

 @Test void stayDetailsRevisionsReplayAndPrescriberRule() throws Exception {
  var nurse=f.who(Set.of("nursing_task:perform","nursing_task:read"));
  var doctor=f.who(Set.of("medication:prescribe"));
  var first=new StayDetails.Change(UUID.randomUUID(),0,"Community pneumonia",null,"Soft","Penicillin","FULL_TREATMENT");
  assertEquals(1,tx(nurse,c->StayDetails.record(c,nurse,encounter,patient,first,now)).revision());
  assertTrue(tx(nurse,c->StayDetails.record(c,nurse,encounter,patient,first,now)).replayed(),"retry replays");
  var reused=new StayDetails.Change(first.command(),1,"Other",null,"Soft","Penicillin","FULL_TREATMENT");
  assertEquals("command_id_reused",assertThrows(StayDetails.Refused.class,()->tx(nurse,c->StayDetails.record(c,nurse,encounter,patient,reused,now))).code());
  var stale=new StayDetails.Change(UUID.randomUUID(),0,"x",null,"","","FULL_TREATMENT");
  assertEquals("stale_revision",assertThrows(StayDetails.Refused.class,()->tx(nurse,c->StayDetails.record(c,nurse,encounter,patient,stale,now))).code());
  var limit=new StayDetails.Change(UUID.randomUUID(),1,"Community pneumonia",doctor.actorId(),"Soft","Penicillin","LIMITED_TREATMENT");
  assertEquals("prescriber_required",assertThrows(StayDetails.Refused.class,()->tx(nurse,c->StayDetails.record(c,nurse,encounter,patient,limit,now))).code());
  assertEquals(2,tx(doctor,c->StayDetails.record(c,doctor,encounter,patient,limit,now)).revision());
  var read=tx(nurse,c->StayDetails.read(c,nurse,encounter,patient,UUID.randomUUID(),now));
  assertEquals(2,read.get("revision"));
  assertEquals("LIMITED_TREATMENT",((Map<?,?>)read.get("details")).get("resuscitationStatus"));
  assertEquals(2,SafetyPgFixture.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_type='stay_details' AND event_type='stay.details_changed' AND aggregate_id=?",encounter));
  try(Connection c=SafetyPgFixture.admin()){
   assertThrows(SQLException.class,()->SafetyPgFixture.exec(c,"UPDATE adt_stay_details SET diet='x' WHERE encounter_id=?",encounter),"append-only");
   // The database repeats the prescriber rule: a status change stamped as not from a prescriber is refused even for the owner role.
   assertThrows(SQLException.class,()->SafetyPgFixture.exec(c,"INSERT INTO adt_stay_details(tenant_id,facility_id,encounter_id,revision,command_id,patient_id,admission_reason,diet,allergies,resuscitation_status,author_is_prescriber,recorded_by,recorded_at) VALUES(?,?,?,3,?,?,'x','','','FULL_TREATMENT',false,?,now())",
    f.tenant,f.fac,encounter,UUID.randomUUID(),patient,nurse.actorId()));
  }
  var outsider=f.who(f.tenant,f.fac2,Set.of("nursing_task:read"));
  assertEquals(0,tx(outsider,c->StayDetails.read(c,outsider,encounter,patient,UUID.randomUUID(),now)).get("revision"),"other facility sees nothing");
 }

 @Test void stayWithoutBedResolvesPatientFromOpenEncounterInScope() throws Exception {
  UUID open=UUID.randomUUID();
  try(Connection c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"INSERT INTO medicuria_longitudinal_cases_quarantine(tenant_id,facility_id,patient_id,encounter_id,revision,key_id,encrypted_snapshot,audit_head) VALUES(?,?,?,?,0,'test-key',?,?)",
    f.tenant,f.fac,patient,open,new byte[32],"0".repeat(64));
   SafetyPgFixture.exec(c,"INSERT INTO encounter_worklist_index(tenant_id,facility_id,patient_id,encounter_id,stage,revision,updated_at) VALUES(?,?,?,?,'ACTIVE',1,now())",f.tenant,f.fac,patient,open);
  }
  var inScope=SafetyPgFixture.seeing(f.who(Set.of("nursing_task:perform","bed:read")),patient);
  assertEquals(patient,tx(inScope,c->StayDetails.patientOfOpenEncounter(c,inScope,open)));
  assertNull(tx(inScope,c->StayDetails.read(c,inScope,open,patient,null,now)).get("requestedReason"),"nobody asked yet");
  try(Connection c=SafetyPgFixture.admin()){
   int rev=0;for(String why:List.of("Fever","Severe malaria, needs a drip"))
    SafetyPgFixture.exec(c,"INSERT INTO admission_request_details(tenant_id,facility_id,encounter_id,revision,command_id,patient_id,reason,content_digest,recorded_by,recorded_at) VALUES(?,?,?,?,?,?,?,?,?,now())",
     f.tenant,f.fac,open,++rev,UUID.randomUUID(),patient,why,"0".repeat(64),inScope.actorId());
  }
  var asked=tx(inScope,c->StayDetails.read(c,inScope,open,patient,null,now));
  assertEquals("Severe malaria, needs a drip",asked.get("requestedReason"),"the doctor's latest reason");
  assertNull(asked.get("details"),"the ward has written nothing itself");
  var change=new StayDetails.Change(UUID.randomUUID(),0,"Severe malaria",inScope.actorId(),"","","FULL_TREATMENT");
  assertEquals(1,tx(inScope,c->StayDetails.record(c,inScope,open,patient,change,now)).revision(),"written at request time, before any bed");
  var outOfScope=f.who(Set.of("nursing_task:perform","bed:read"));
  assertEquals("permission_denied",assertThrows(StayDetails.Refused.class,()->tx(outOfScope,c->StayDetails.patientOfOpenEncounter(c,outOfScope,open))).code());
  var elsewhere=SafetyPgFixture.seeing(f.who(f.tenant,f.fac2,Set.of("nursing_task:perform")),patient);
  assertEquals("encounter_not_in_bed",assertThrows(StayDetails.Refused.class,()->tx(elsewhere,c->StayDetails.patientOfOpenEncounter(c,elsewhere,open))).code(),"RLS hides other facilities");
  assertEquals("encounter_not_in_bed",assertThrows(StayDetails.Refused.class,()->tx(inScope,c->StayDetails.patientOfOpenEncounter(c,inScope,UUID.randomUUID()))).code());
 }

 @Test void wardSettingsNeedAnotherPerson() throws Exception {
  var admin1=f.who(Set.of("clinical:workflow_rules"));var admin2=f.who(Set.of("clinical:workflow_rules"));var reader=f.who(Set.of("bed:read"));
  Map<String,Integer> nums=new LinkedHashMap<>();for(var b:WardObservationSettings.NUMBERS)nums.put(b.name(),b.dflt());nums.put("roundHours",6);
  var p=new WardObservationSettings.Proposal(UUID.randomUUID(),nums,Map.of("cleanBeforeReuse",true,"isolationWarning",false),"LOCAL_POLICY");
  long v=tx(admin1,c->WardObservationSettings.propose(c,admin1,p,now)).version();
  assertTrue(tx(admin1,c->WardObservationSettings.propose(c,admin1,p,now)).replayed());
  assertEquals("proposal_open",assertThrows(WardObservationSettings.Refused.class,()->tx(admin2,c->WardObservationSettings.propose(c,admin2,new WardObservationSettings.Proposal(UUID.randomUUID(),nums,p.flags(),"LOCAL_POLICY"),now))).code());
  assertEquals("self_approval",assertThrows(WardObservationSettings.Refused.class,()->tx(admin1,c->WardObservationSettings.decide(c,admin1,UUID.randomUUID(),v,"APPROVE","SECOND_PERSON_APPROVED",now))).code());
  var before=tx(reader,c->WardObservationSettings.view(c,reader));
  // Hours between rounds and the late minutes are in force only once a version is approved: the page says so instead of showing 4 hours.
  assertNull(((Map<?,?>)before.get("values")).get("roundHours"));assertNull(((Map<?,?>)before.get("values")).get("taskLateMinutes"));
  assertEquals(4,((Map<?,?>)before.get("defaults")).get("roundHours"));
  assertNotNull(before.get("pending"));assertEquals(true,before.get("secondPerson"),"another person approves, as shipped");
  tx(admin2,c->WardObservationSettings.decide(c,admin2,UUID.randomUUID(),v,"APPROVE","SECOND_PERSON_APPROVED",now));
  var after=tx(reader,c->WardObservationSettings.view(c,reader));
  assertEquals(6,((Map<?,?>)after.get("values")).get("roundHours"));
  assertEquals(false,((Map<?,?>)after.get("values")).get("isolationWarning"));
  assertNull(after.get("pending"));
  assertEquals(2,SafetyPgFixture.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_type='ward_observation_settings' AND aggregate_id=?",f.fac));
  try(Connection c=SafetyPgFixture.admin()){
   // The database refuses an approval by the proposer, whatever the caller.
   long pv=v;
   assertThrows(SQLException.class,()->SafetyPgFixture.exec(c,"INSERT INTO adt_ward_observation_settings(tenant_id,facility_id,version,command_id,kind,refers_version,reason_code,proposed_by,changed_by,changed_at) VALUES(?,?,99,?,'DECLINED',?,'LOCAL_POLICY',?,?,now())",
    f.tenant,f.fac,UUID.randomUUID(),pv,admin1.actorId(),admin1.actorId()));
  }
 }

 /** The rule ward.limits_second_person is off: what one administrator saves is in force at once, once, and nothing is left waiting. */
 @Test void wardSettingsApplyAtOnceWhenOnePersonMayDoBoth() throws Exception {
  var admin=f.who(Set.of("clinical:workflow_rules"));
  try(Connection c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,'ward.limits_second_person',1,?,false,'STAFFING',?,now())",f.tenant,f.fac,UUID.randomUUID(),admin.actorId());
  }
  Map<String,Integer> nums=new LinkedHashMap<>();for(var b:WardObservationSettings.NUMBERS)nums.put(b.name(),b.dflt());nums.put("roundHours",3);
  var p=new WardObservationSettings.Proposal(UUID.randomUUID(),nums,Map.of("cleanBeforeReuse",true,"isolationWarning",true),"LOCAL_POLICY");
  tx(admin,c->WardObservationSettings.propose(c,admin,p,now));
  assertTrue(tx(admin,c->WardObservationSettings.propose(c,admin,p,now)).replayed());
  var after=tx(admin,c->WardObservationSettings.view(c,admin));
  assertEquals(3,((Map<?,?>)after.get("values")).get("roundHours"));assertNull(after.get("pending"));assertEquals(false,after.get("secondPerson"));
  assertEquals(2,SafetyPgFixture.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_type='ward_observation_settings' AND aggregate_id=?",f.fac));
 }

 @Test void dischargePlanLinesAreAppendOnly() throws Exception {
  var nurse=f.who(Set.of("nursing_task:perform","nursing_task:read"));
  var plan=new DischargePlan.Plan(UUID.randomUUID(),0,LocalDate.now().plusDays(1),"Home","Amoxicillin 500 mg three times a day for 5 days","Clinic in 7 days","Blood culture");
  assertEquals(1,tx(nurse,c->DischargePlan.record(c,nurse,encounter,patient,plan,now)).revision());
  assertTrue(tx(nurse,c->DischargePlan.record(c,nurse,encounter,patient,plan,now)).replayed());
  var read=tx(nurse,c->DischargePlan.read(c,nurse,encounter,patient));
  assertEquals("Blood culture",((Map<?,?>)read.get("plan")).get("awaitedResults"));
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_type='discharge_plan' AND aggregate_id=?",encounter));
  try(Connection c=SafetyPgFixture.admin()){assertThrows(SQLException.class,()->SafetyPgFixture.exec(c,"DELETE FROM adt_discharge_plan_lines WHERE encounter_id=?",encounter));}
  var ward=f.who(Set.of("bed:read"));
  var counts=tx(ward,c->WardRegisterCounts.read(c,ward,30,now));
  assertTrue(counts.containsKey("byWard")&&counts.containsKey("bedStates")&&counts.containsKey("admissionStates"));
 }
}
