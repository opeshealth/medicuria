package org.medicuria.triage;

import java.sql.*;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.junit.jupiter.api.*;
import org.medicuria.safety.SafetyPgFixture;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** Calls to patients (V800 + R800) on the restricted runtime role with FORCE ROW LEVEL SECURITY. All identities and patients are synthetic. */
final class PatientCallsPgIntegrationTest {
 private final SafetyPgFixture f=new SafetyPgFixture();
 private TrustedAccessContext doctor;
 private PatientCalls calls;
 private UUID patient;
 private final Instant now=Instant.now().minusSeconds(60).truncatedTo(ChronoUnit.MILLIS);

 @BeforeEach void setup() throws Exception {
  Assumptions.assumeTrue(SafetyPgFixture.enabled());
  f.base();
  patient=f.patient();
  doctor=SafetyPgFixture.seeing(f.who(Set.of("triage:read","triage:receive")),patient);
  var scoped=f.scoped(doctor);
  calls=new PatientCalls(scoped::open);
 }

 @Test void aCallIsRecordedOnceWithItsAuditAndEventAndIsAppendOnly() throws Exception {
  UUID command=UUID.randomUUID();
  var first=calls.record(doctor,command,patient,"REACHED","Come back tomorrow for a repeat test","Full blood count","12345",now);
  assertFalse(first.replayed());
  // A retry after a lost reply returns the same call and writes nothing more.
  var again=calls.record(doctor,command,patient,"REACHED","Come back tomorrow for a repeat test","Full blood count","12345",now.plusSeconds(3));
  assertTrue(again.replayed());assertEquals(first.call().callId(),again.call().callId());
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_patient_calls WHERE command_id=?",command));
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE subject_id=? AND action='patient.call.recorded'",first.call().callId()));
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_type='patient_contact_call' AND event_type='patient.call.recorded' AND aggregate_id=?",first.call().callId()));
  // The event carries references only: no message, no number.
  assertEquals(0,SafetyPgFixture.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND payload::text ~* 'tomorrow|12345'",first.call().callId()));
  // The same id with other content is refused.
  var e=assertThrows(ConsultationJdbc.Refused.class,()->calls.record(doctor,command,patient,"NO_ANSWER",null,null,null,now));
  assertEquals("command_id_reused",e.code());
  try(Connection c=SafetyPgFixture.admin()){
   assertThrows(SQLException.class,()->SafetyPgFixture.exec(c,"UPDATE consultation_patient_calls SET outcome='NO_ANSWER' WHERE call_id=?",first.call().callId()));
  }
  try(Connection c=SafetyPgFixture.admin()){
   assertThrows(SQLException.class,()->SafetyPgFixture.exec(c,"DELETE FROM consultation_patient_calls WHERE call_id=?",first.call().callId()));
  }
  assertEquals(1,calls.history(patient).size());
 }

 @Test void aReachedCallNeedsWhatWasSaidAndBadInputIsRefused(){
  assertThrows(IllegalArgumentException.class,()->calls.record(doctor,UUID.randomUUID(),patient,"REACHED",null,null,null,now));
  assertThrows(IllegalArgumentException.class,()->calls.record(doctor,UUID.randomUUID(),patient,"MAYBE",null,null,null,now));
  assertThrows(IllegalArgumentException.class,()->calls.record(doctor,UUID.randomUUID(),patient,"NO_ANSWER",null,null,"call me",now));
  var ok=calls.record(doctor,UUID.randomUUID(),patient,"NO_ANSWER",null,null,null,now);
  assertNull(ok.call().message());
 }

 @Test void anotherFacilitySeesNothing() throws Exception {
  calls.record(doctor,UUID.randomUUID(),patient,"MESSAGE_LEFT","Please call the clinic",null,null,now);
  var scoped=f.scoped(f.who(f.tenant,f.fac2,Set.of("triage:read")));
  var other=new PatientCalls(scoped::open);
  assertTrue(other.history(patient).isEmpty());
 }
}
