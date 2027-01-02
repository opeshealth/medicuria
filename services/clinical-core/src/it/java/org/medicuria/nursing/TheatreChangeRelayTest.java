package org.medicuria.nursing;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.*;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/** An operation theatre moved or cancelled reaches the team of the patient's ward once, by bed and without a name. */
class TheatreChangeRelayTest {
 private static final UUID T=UUID.randomUUID(),F=UUID.randomUUID(),E=UUID.randomUUID(),NURSE=UUID.randomUUID(),DOCTOR=UUID.randomUUID();
 private static ClinicalOutboxDispatcher.Event event(String type,String kind,UUID... people){
  return new ClinicalOutboxDispatcher.Event(T,F,E,TheatreChangeRelay.AGGREGATE,E,1,type,1,E,ContentJson.canonical(Map.of("kind",kind,"bed","SYN-B1","recipientIds",Arrays.stream(people).map(UUID::toString).toList())),1);
 }
 private static final class Inbox implements ServiceReader {
  final List<Map<String,Object>> sent=new ArrayList<>();int away=Integer.MAX_VALUE;
  @Override public Optional<Object> get(TrustedAccessContext a,String path){throw new AssertionError("no read");}
  @Override public Reply post(TrustedAccessContext a,String path,Map<String,Object> body){
   assertEquals(TheatreChangeRelay.COMPOSE,path);
   if(sent.size()>=away)throw new SafetyRefused("unavailable");
   sent.add(body);return new Reply(201,Map.of("module","M37","recordType","MESSAGE","facility",F.toString()));
  }
 }

 @Test void eachPersonOfTheWardGetsOneMessageThatNamesTheBed()throws Exception{
  var inbox=new Inbox();new TheatreChangeRelay(inbox).publish(event(TheatreChangeRelay.CHANGED,"CANCELLED",DOCTOR,NURSE));
  assertEquals(List.of(DOCTOR.toString(),NURSE.toString()),inbox.sent.stream().map(m->m.get("recipientRef")).toList());
  assertEquals(2,inbox.sent.stream().map(m->m.get("commandId")).distinct().count());
  assertTrue(String.valueOf(inbox.sent.get(0).get("body")).contains("Bed SYN-B1")&&String.valueOf(inbox.sent.get(0).get("body")).contains("Lit SYN-B1"));
 }
 @Test void aRetryAfterAnOutageRepeatsTheSameCommand()throws Exception{
  var inbox=new Inbox();var relay=new TheatreChangeRelay(inbox);var e=event(TheatreChangeRelay.CHANGED,"MOVED",DOCTOR,NURSE);
  inbox.away=1;assertThrows(ClinicalOutboxDispatcher.Unavailable.class,()->relay.publish(e));
  inbox.away=Integer.MAX_VALUE;relay.publish(e);
  assertEquals(inbox.sent.get(0).get("commandId"),inbox.sent.get(1).get("commandId"));
 }
 /** News that waited through an outage says when the change was made, and a time that has passed is never announced as new. */
 @Test void lateNewsSaysWhenItHappenedAndThatTheTimeHasPassed(){
  var said=new TreeMap<String,Object>(Map.of("kind","CANCELLED","bed","SYN-B1","recipientIds",List.of(NURSE.toString()),"changedAt","01/01/2027 20:00","operationAt","02/01/2027 08:00","passed",true));
  var late=TheatreChangeRelay.requests(new ClinicalOutboxDispatcher.Event(T,F,E,TheatreChangeRelay.AGGREGATE,E,1,TheatreChangeRelay.CHANGED,1,E,ContentJson.canonical(said),1)).getFirst();
  assertTrue(String.valueOf(late.get("title")).startsWith("Late news: "));
  for(String part:List.of("01/01/2027 20:00","02/01/2027 08:00","That time has passed","Cette heure est passée"))assertTrue(String.valueOf(late.get("body")).contains(part),part);
  said.put("passed",false);
  var ahead=TheatreChangeRelay.requests(new ClinicalOutboxDispatcher.Event(T,F,E,TheatreChangeRelay.AGGREGATE,E,1,TheatreChangeRelay.CHANGED,1,E,ContentJson.canonical(said),1)).getFirst();
  assertEquals("Operation cancelled / Opération annulée",ahead.get("title"));assertTrue(String.valueOf(ahead.get("body")).contains("Changed on 01/01/2027 20:00"));
 }
 /** Real PostgreSQL: after an outage theatre is asked from the last reading on, page after page, and the place only moves forward. */
 @Test void afterAnOutageTheReadingGoesOnWhereItEnded()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));
  var f=new NursingFixture();var a=f.who(f.tenant,f.fac,Set.of());Instant now=Instant.parse("2027-01-10T12:00:00Z"),ended=Instant.parse("2027-01-05T12:00:00Z"),page=Instant.parse("2027-01-08T12:00:00Z");
  var connections=f.scoped(a);
  NursingDb.<Void>tx(connections,c->{TheatreChangeRelay.readUpTo(c,a,ended);return null;});
  List<String> asked=new ArrayList<>();
  ServiceReader theatre=(who,path)->{asked.add(path);boolean first=asked.size()==1;
   return Optional.of(Map.of("items",List.of(),"more",first,"readThrough",(first?page:now).toString()));};
  assertEquals(1,TheatreChangeRelay.round(List.of(a),theatre,x->connections,NursingFixture.AUTH,java.time.Clock.fixed(now,java.time.ZoneOffset.UTC)));
  assertEquals(List.of(TheatreChangeRelay.PATH+"?since="+ended,TheatreChangeRelay.PATH+"?since="+page),asked);
  assertEquals(now,NursingDb.<Instant>tx(connections,c->TheatreChangeRelay.readThrough(c,a)));
  NursingDb.<Void>tx(connections,c->{TheatreChangeRelay.readUpTo(c,a,ended);return null;});
  assertEquals(now,NursingDb.<Instant>tx(connections,c->TheatreChangeRelay.readThrough(c,a)),"never back");
 }
 @Test void anEventThatCannotBeReadIsNeverMarkedDelivered(){
  var relay=new TheatreChangeRelay(new Inbox());
  assertThrows(IllegalStateException.class,()->relay.publish(event(TheatreChangeRelay.CHANGED,"MOVED")));
  assertThrows(IllegalStateException.class,()->relay.publish(event(TheatreChangeRelay.CHANGED,"OTHER",NURSE)));
  assertThrows(IllegalStateException.class,()->relay.publish(event("nursing_theatre.other","MOVED",NURSE)));
 }
 @Test void theatresAnswerIsReadAndAForeignPatientReferenceIsLeftOut(){
  UUID change=UUID.randomUUID(),patient=UUID.randomUUID();
  var mine=Map.<String,Object>of("changeId",change.toString(),"patientRef",patient.toString(),"kind","WAITING","surgeonId",DOCTOR.toString(),"changedAt","2027-01-02T08:00:00Z");
  var other=Map.<String,Object>of("changeId",UUID.randomUUID().toString(),"patientRef","ext-pt-1","kind","MOVED","surgeonId",DOCTOR.toString());
  assertEquals(List.of(new TheatreChangeRelay.Change(change,patient,"WAITING",DOCTOR,Instant.parse("2027-01-02T08:00:00Z"),null)),TheatreChangeRelay.changes(Map.of("items",List.of(mine,other))));
  assertThrows(SafetyRefused.class,()->TheatreChangeRelay.changes(Map.of("error","x")));
 }
 /** Real PostgreSQL: the event is written once with its audit row, and only for a patient in a bed. */
 @Test void aChangeIsKeptOnceForAPatientInABed()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));
  var f=new NursingFixture();var a=f.who(f.tenant,f.fac,Set.of());UUID ward=UUID.randomUUID(),bed=UUID.randomUUID(),patient=UUID.randomUUID(),encounter=UUID.randomUUID();
  try(var c=NursingFixture.admin()){
   c.setAutoCommit(false);
   // Seeded straight into the tables: admitting a patient is not under test here.
   try(var s=c.createStatement()){s.execute("SET LOCAL session_replication_role=replica");}
   f.exec(c,"INSERT INTO ward_units(tenant_id,facility_id,ward_id,ward_code,ward_name,status,created_at) VALUES(?,?,?,?,?,'ACTIVE',now())",f.tenant,f.fac,ward,"SYN-W","Synthetic ward");
   f.exec(c,"INSERT INTO ward_beds(tenant_id,facility_id,bed_id,ward_id,bed_code,status,revision,created_at) VALUES(?,?,?,?,'SYN-B1','IN_SERVICE',1,now())",f.tenant,f.fac,bed,ward);
   f.exec(c,"INSERT INTO bed_assignments(tenant_id,facility_id,assignment_id,command_id,bed_id,patient_id,encounter_id,assigned_at,assigned_by) VALUES(?,?,?,?,?,?,?,now(),?)",f.tenant,f.fac,UUID.randomUUID(),UUID.randomUUID(),bed,patient,encounter,DOCTOR);
   f.exec(c,"INSERT INTO encounter_worklist_index(tenant_id,facility_id,encounter_id,patient_id,responsible_clinician,stage,revision,updated_at) VALUES(?,?,?,?,?,'ACTIVE',1,now())",f.tenant,f.fac,encounter,patient,DOCTOR);
   c.commit();
  }
  var x=new TheatreChangeRelay.Change(UUID.randomUUID(),patient,"CANCELLED",null,Instant.now(),null);
  var connections=f.scoped(a);
  assertTrue(NursingDb.<Boolean>tx(connections,c->TheatreChangeRelay.keep(c,a,x,NursingFixture.AUTH,Instant.now())));
  assertFalse(NursingDb.<Boolean>tx(connections,c->TheatreChangeRelay.keep(c,a,x,NursingFixture.AUTH,Instant.now())),"read again, not told again");
  assertEquals(1,f.count("SELECT count(*) FROM clinical_outbox WHERE event_id=? AND payload->>'bed'='SYN-B1' AND payload->'recipientIds'->>0=?",x.id(),DOCTOR.toString()));
  assertEquals(1,f.count("SELECT count(*) FROM nursing_audit_chain WHERE aggregate_id=? AND operation='nursing_theatre.case_changed'",x.id()));
  var surgeon=new TheatreChangeRelay.Change(UUID.randomUUID(),patient,"MOVED",DOCTOR,Instant.now(),null);
  assertFalse(NursingDb.<Boolean>tx(connections,c->TheatreChangeRelay.keep(c,a,surgeon,NursingFixture.AUTH,Instant.now())),"the surgeon has theatre's own message");
  var elsewhere=new TheatreChangeRelay.Change(UUID.randomUUID(),UUID.randomUUID(),"MOVED",null,Instant.now(),null);
  assertFalse(NursingDb.<Boolean>tx(connections,c->TheatreChangeRelay.keep(c,a,elsewhere,NursingFixture.AUTH,Instant.now())));
  // This stay belongs to no registered patient, and other tests read every stay: it goes again.
  try(var c=NursingFixture.admin()){c.setAutoCommit(false);try(var s=c.createStatement()){s.execute("SET LOCAL session_replication_role=replica");}
   f.exec(c,"DELETE FROM bed_assignments WHERE encounter_id=?",encounter);f.exec(c,"DELETE FROM encounter_worklist_index WHERE encounter_id=?",encounter);c.commit();}
 }
}
