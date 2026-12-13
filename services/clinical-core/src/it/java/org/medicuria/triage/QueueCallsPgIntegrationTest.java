package org.medicuria.triage;

import java.sql.*;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.junit.jupiter.api.*;
import org.medicuria.safety.SafetyPgFixture;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** Calling patients (V490 + R490) on the restricted runtime role with FORCE ROW LEVEL SECURITY. All identities and patients are synthetic. */
final class QueueCallsPgIntegrationTest {
 private final SafetyPgFixture f=new SafetyPgFixture();
 private TrustedAccessContext staff;
 private ConsultationJdbc db;
 private QueueCalls calls;
 private UUID patient,point,entry;
 private final Instant start=Instant.now().minusSeconds(300).truncatedTo(ChronoUnit.MILLIS);

 @BeforeEach void setup() throws Exception {
  Assumptions.assumeTrue(SafetyPgFixture.enabled());
  f.base();
  patient=f.patient();
  staff=SafetyPgFixture.seeing(f.who(Set.of("triage:read","triage:receive","consultation:manage")),patient);
  db=new ConsultationJdbc(f.scoped(staff));
  calls=new QueueCalls(f.scoped(staff));
  point=db.create(staff,UUID.randomUUID(),"ROOM","Consultation","Consultation","",start).pointId();
  db.assign(staff,point,new ConsultationJdbc.Staff(staff.actorId(),"DOCTOR","Synthetic clinician"),start);
  entry=db.enqueue(staff,new ConsultationJdbc.NewEntry(patient,point,"REGISTRATION",null,null,null,false,"PAID"),start).entryId();
 }
 private List<String> outcomes()throws SQLException{
  try(Connection c=SafetyPgFixture.admin();PreparedStatement s=c.prepareStatement("SELECT outcome FROM consultation_queue_calls WHERE subject_id=? ORDER BY called_at,call_id")){
   s.setObject(1,entry);try(ResultSet r=s.executeQuery()){List<String> out=new ArrayList<>();while(r.next())out.add(r.getString(1));return out;}
  }
 }

 @Test void blockAndFloorAreSetWithTheDoorAndKeptWhenNotSent() throws Exception {
  int revision=db.point(point).orElseThrow().revision();
  assertEquals(revision+1,calls.setPlace(staff,point,revision,"3B",Optional.of("B"),Optional.of("2"),start));
  var p=calls.points().stream().filter(x->x.pointId().equals(point)).findFirst().orElseThrow();
  assertEquals("3B",p.door());assertEquals("B",p.block());assertEquals("2",p.floor());
  // The door alone keeps block and floor; an empty value clears one; the display carries them, with no patient detail.
  assertEquals(revision+2,calls.setDoor(staff,point,revision+1,"4",start));
  p=calls.points().stream().filter(x->x.pointId().equals(point)).findFirst().orElseThrow();
  assertEquals("4",p.door());assertEquals("B",p.block());assertEquals("2",p.floor());
  assertEquals(revision+3,calls.setPlace(staff,point,revision+2,"4",null,Optional.empty(),start));
  assertNull(calls.display(point,start).point().floor());assertEquals("B",calls.display(point,start).point().block());
  assertThrows(IllegalArgumentException.class,()->calls.setPlace(staff,point,revision+3,"4",Optional.of("<b>"),null,start));
  assertThrows(ConsultationJdbc.Refused.class,()->calls.setPlace(staff,point,revision,"4",Optional.of("C"),null,start));
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE subject_id=? AND action='point.place_set' AND reason='door=3B; block=B; floor=2'",point));
 }

 @Test void doctorsCallsRecordTheDoorAndOnlyRealCallsTellThePatient() throws Exception {
  int revision=db.point(point).orElseThrow().revision();
  assertEquals(revision+1,calls.setDoor(staff,point,revision,"3B",start));
  assertThrows(ConsultationJdbc.Refused.class,()->calls.setDoor(staff,point,revision,"4",start));
  assertEquals("3B",calls.points().stream().filter(p->p.pointId().equals(point)).findFirst().orElseThrow().door());

  db.act(staff,entry,"CALL",1,null,start.plusSeconds(10));
  db.act(staff,entry,"NO_ANSWER",2,null,start.plusSeconds(20));
  db.act(staff,entry,"CALL",3,null,start.plusSeconds(30));
  assertEquals(List.of("CALLED","NO_ANSWER","RECALLED"),outcomes());
  assertEquals(3,SafetyPgFixture.count("SELECT count(*) FROM consultation_queue_calls WHERE subject_id=? AND called_by=? AND door_label='3B' AND point_id=?",entry,staff.actorId(),point));
  // An unanswered call tells nobody; each call and call again leaves one references-only event.
  assertEquals(2,SafetyPgFixture.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_type='consultation_call' AND event_type='consultation.queue.called' AND correlation_id=?",entry));
  assertEquals(0,SafetyPgFixture.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_type='consultation_call' AND correlation_id=? AND payload::text ~* 'name|phone'",entry));

  var status=calls.patient(patient,start.plusSeconds(40));
  assertEquals("RECALLED",status.call().outcome());assertEquals("3B",status.call().door());
  // Without an arrival number (V484) the display shows no call: nothing invented, no name.
  var board=calls.display(point,start.plusSeconds(40));
  assertTrue(board.called().isEmpty());assertEquals("3B",board.point().door());
  assertEquals(3,calls.history(entry).size());
 }

 @Test void triageCallIsRecordedOncePerCommandAndTheRecordIsAppendOnly() throws Exception {
  UUID command=UUID.randomUUID(),triageCase=UUID.randomUUID();
  var first=calls.triage(staff,command,triageCase,patient,"CALLED",start);
  var again=calls.triage(staff,command,triageCase,patient,"CALLED",start.plusSeconds(5));
  assertEquals(first.callId(),again.callId());
  // Assigned as doctor only: no nurse or triage point, so no door is assumed.
  assertNull(first.pointId());assertNull(first.door());
  try(Connection c=SafetyPgFixture.admin()){
   assertThrows(SQLException.class,()->SafetyPgFixture.exec(c,"UPDATE consultation_queue_calls SET outcome='NO_ANSWER' WHERE call_id=?",first.callId()));
  }
  try(Connection c=SafetyPgFixture.admin()){
   assertThrows(SQLException.class,()->SafetyPgFixture.exec(c,"DELETE FROM consultation_queue_calls WHERE call_id=?",first.callId()));
  }
  // Another facility sees nothing.
  var other=new QueueCalls(f.scoped(f.who(f.tenant,f.fac2,Set.of("triage:read"))));
  assertNull(other.patient(patient,start.plusSeconds(10)).call());
 }
}
