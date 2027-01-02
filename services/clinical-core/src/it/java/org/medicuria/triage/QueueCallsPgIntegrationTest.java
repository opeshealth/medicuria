package org.medicuria.triage;

import java.sql.*;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.junit.jupiter.api.*;
import org.medicuria.safety.HospitalWords;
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
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE subject_id=? AND action='triage.call_recorded' AND actor_id=?",first.callId(),staff.actorId()),"one audit record, in the same transaction");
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

 /** Setting m03.queueDisplay.callShownMinutes: 15 minutes until the hospital chooses; its own minutes then hold for the patient's status and for the message. */
 @Test void theHospitalChoosesHowLongACallIsShown() throws Exception {
  db.act(staff,entry,"CALL",1,null,start);
  assertNotNull(calls.patient(patient,start.plusSeconds(14*60)).call());
  assertNull(calls.patient(patient,start.plusSeconds(16*60)).call());assertTrue(calls.current(entry,start.plusSeconds(16*60)).isEmpty());
  new ConsultationArrivals(f.scoped(staff)).changeOption(staff,UUID.randomUUID(),0,ArrivalOption.CALL_SHOWN_MINUTES,30,"HOSPITAL_POLICY",start);
  assertNotNull(calls.patient(patient,start.plusSeconds(16*60)).call());assertTrue(calls.current(entry,start.plusSeconds(16*60)).isPresent());
  assertNull(calls.patient(patient,start.plusSeconds(31*60)).call());
  db.act(staff,entry,"NO_ANSWER",2,null,start.plusSeconds(20));db.act(staff,entry,"CALL",3,null,start.plusSeconds(30));
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_type='consultation_call' AND correlation_id=? AND payload->>'shownMinutes'='30'",entry));
 }

 /** V1621: a word is the hospital's own only on the list it was added to, only while it stands there, and only for that facility. */
 @Test void theHospitalAddsItsOwnWords() throws Exception {
  assertFalse(own(staff,"scanReasons","POWER_CUT"),"the list starts empty");
  var settings=new ConsultationArrivals(f.scoped(staff));
  var words=List.of(Map.of("code","POWER_CUT","en","Power cut","fr","Coupure de courant"));
  UUID command=UUID.randomUUID();
  assertEquals(1,settings.changeOption(staff,command,0,ArrivalOption.SCAN_REASONS,words,"HOSPITAL_POLICY",start).version());
  assertEquals(1,settings.changeOption(staff,command,0,ArrivalOption.SCAN_REASONS,words,"HOSPITAL_POLICY",start).version(),"the same change again is the same version");
  assertTrue(own(staff,"scanReasons","POWER_CUT"));assertFalse(own(staff,"newbornCare","POWER_CUT"));assertFalse(own(staff,"scanReasons","POWER"));
  assertFalse(own(f.who(f.tenant,f.fac2,Set.of("triage:read")),"scanReasons","POWER_CUT"));
  settings.changeOption(staff,UUID.randomUUID(),1,ArrivalOption.SCAN_REASONS,"","HOSPITAL_POLICY",start);
  assertFalse(own(staff,"scanReasons","POWER_CUT"),"taken off the list");
 }
 private boolean own(TrustedAccessContext a,String list,String code)throws Exception{
  try(Connection c=f.scoped(a).open()){boolean known=HospitalWords.known(c,a,list,code);c.rollback();return known;}
 }

 /** Inserts one call row directly (as the migration owner), the way ConsultationJdbc.act records it, with a ticket number. */
 private void called(UUID tenant,UUID facility,UUID at,int number,String outcome,Instant when)throws SQLException{
  try(Connection c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"INSERT INTO consultation_queue_calls(tenant_id,facility_id,call_id,command_id,stage,subject_id,patient_id,point_id,queue_number,door_label,outcome,called_by,called_at) "
    +"VALUES(?,?,?,?,'CONSULTATION',?,?,?,?,'3B',?,?,?)",tenant,facility,UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),patient,at,number,outcome,staff.actorId(),Timestamp.from(when));
  }
 }

 @Test void earlierNumbersAreTodaysCalledTicketsNewestFirstCappedByTheSettingAndKeptPerFacility() throws Exception {
  Instant dayStart=start.minusSeconds(3600),now=start.plusSeconds(600);
  called(f.tenant,f.fac,point,7,"CALLED",dayStart.minusSeconds(60));       // yesterday: not today's
  called(f.tenant,f.fac,point,8,"CALLED",start.plusSeconds(10));
  called(f.tenant,f.fac,point,9,"NO_ANSWER",start.plusSeconds(20));        // never reached the patient: not shown
  called(f.tenant,f.fac,point,10,"RECALLED",start.plusSeconds(30));
  for(int n=11;n<=18;n++)called(f.tenant,f.fac,point,n,"CALLED",start.plusSeconds(30L+n));
  var board=calls.display(point,now,dayStart);
  // Install default 6; newest first; numbers only (the record carries no patient, subject or actor).
  assertEquals(List.of(18,17,16,15,14,13),board.earlier());
  assertEquals(QueueCalls.EARLIER_DEFAULT,calls.displaySettings().earlierCount());
  assertEquals(0L,calls.displaySettings().version());

  // The administrator sets 3: one version, one audit row; the same command again is a replay; an old version is refused.
  UUID cmd=UUID.randomUUID();
  assertEquals(1L,calls.changeDisplaySettings(staff,cmd,0,3,"HOSPITAL_POLICY",now).version());
  assertTrue(calls.changeDisplaySettings(staff,cmd,0,3,"HOSPITAL_POLICY",now).replayed());
  assertThrows(ConsultationJdbc.Refused.class,()->calls.changeDisplaySettings(staff,cmd,0,4,"HOSPITAL_POLICY",now));
  assertThrows(ConsultationJdbc.Refused.class,()->calls.changeDisplaySettings(staff,UUID.randomUUID(),0,4,"HOSPITAL_POLICY",now));
  assertThrows(IllegalArgumentException.class,()->calls.changeDisplaySettings(staff,UUID.randomUUID(),1,21,"HOSPITAL_POLICY",now));
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_audit WHERE subject_id=? AND action='display.settings_changed'",f.fac));
  assertEquals(List.of(18,17,16),calls.display(point,now,dayStart).earlier());
  // 0 lists no number (the line shows a dash).
  assertEquals(2L,calls.changeDisplaySettings(staff,UUID.randomUUID(),1,0,"HOSPITAL_POLICY",now).version());
  assertEquals(List.of(),calls.display(point,now,dayStart).earlier());

  // Another facility: its own point and its own setting (default 6); it never sees this facility's numbers or point.
  var otherStaff=f.who(f.tenant,f.fac2,Set.of("triage:read","triage:receive","consultation:manage"));
  var otherDb=new ConsultationJdbc(f.scoped(otherStaff));
  UUID otherPoint=otherDb.create(otherStaff,UUID.randomUUID(),"ROOM2","Consultation","Consultation","",start).pointId();
  called(f.tenant,f.fac2,otherPoint,42,"CALLED",start.plusSeconds(15));
  var other=new QueueCalls(f.scoped(otherStaff));
  assertEquals(List.of(42),other.display(otherPoint,now,dayStart).earlier());
  assertEquals(QueueCalls.EARLIER_DEFAULT,other.displaySettings().earlierCount());
  assertThrows(ConsultationJdbc.Refused.class,()->other.display(point,now,dayStart));
  // The setting rows are append-only.
  try(Connection c=SafetyPgFixture.admin()){
   assertThrows(SQLException.class,()->SafetyPgFixture.exec(c,"UPDATE consultation_display_settings SET earlier_count=5"));
  }
 }
}
