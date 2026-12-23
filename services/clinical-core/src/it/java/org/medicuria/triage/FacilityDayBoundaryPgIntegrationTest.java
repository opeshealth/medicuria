package org.medicuria.triage;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.*;
import org.medicuria.facility.FacilityZone;
import org.medicuria.http.BearerAdmission;
import org.medicuria.safety.SafetyPgFixture;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;

/**
 * The day of a queue number is the hospital's day, not the server's: the real arrivals handler on the restricted PostgreSQL role, with a clock
 * that the test moves across local midnight. Two synthetic hospitals share the deployment: the first has set its time zone (UTC+1, no daylight
 * saving), the second has not and keeps the deployment's zone. Nobody here is a patient: arrivals are names typed at the gate.
 */
final class FacilityDayBoundaryPgIntegrationTest {
 private static final String CLERK="synthetic-gate-clerk-0001",OTHER_CLERK="synthetic-gate-clerk-0002";
 private static final Instant BEFORE_LOCAL_MIDNIGHT=Instant.parse("2026-12-11T22:50:00Z"),AFTER_LOCAL_MIDNIGHT=Instant.parse("2026-12-11T23:30:00Z"),
  AFTER_UTC_MIDNIGHT=Instant.parse("2026-12-12T00:10:00Z");
 private static final class Moving extends Clock {
  volatile Instant now=BEFORE_LOCAL_MIDNIGHT;
  @Override public Instant instant(){return now;}
  @Override public ZoneId getZone(){return ZoneOffset.UTC;}
  @Override public Clock withZone(ZoneId z){return this;}
 }
 private final SafetyPgFixture f=new SafetyPgFixture();
 private final HttpClient client=HttpClient.newHttpClient();
 private final Moving clock=new Moving();
 private HttpServer server;
 private ExecutorService workers;
 private URI url;
 private UUID point,otherPoint;

 @BeforeEach void setup() throws Exception {
  Assumptions.assumeTrue(SafetyPgFixture.enabled());
  f.base();
  var manager=f.who(Set.of("consultation:manage"));
  var otherManager=f.who(f.tenant,f.fac2,Set.of("consultation:manage"));
  point=new ConsultationJdbc(f.scoped(manager)).create(manager,UUID.randomUUID(),"GATE","Consultation","Consultation","",clock.instant()).pointId();
  otherPoint=new ConsultationJdbc(f.scoped(otherManager)).create(otherManager,UUID.randomUUID(),"GATE","Consultation","Consultation","",clock.instant()).pointId();
  Map<String,TrustedAccessContext> sessions=Map.of(CLERK,f.who(Set.of("consultation:arrival")),OTHER_CLERK,f.who(f.tenant,f.fac2,Set.of("consultation:arrival")));
  // The session is valid around whatever time the test clock shows.
  var auth=new TrustedSessionAdmission(token->Optional.ofNullable(sessions.get(token)).map(a->new TrustedSessionAdmission.VerifiedIdentity(
    "synthetic","medicuria-test",a.actorId(),a.tenantId(),a.facilityId(),clock.instant().minusSeconds(30),clock.instant().plusSeconds(600),true,false)),
    id->sessions.values().stream().filter(a->a.actorId().equals(id.actor())).map(a->new TrustedSessionAdmission.Privileges(a.capabilities(),a.permittedPatientIds(),true,true)).findFirst(),
    "synthetic","medicuria-test");
  // The first hospital has set its zone in its settings; the second has not, so the deployment's zone (UTC in this test) applies to it.
  var zone=FacilityZone.of(ZoneId.of("UTC"),a->a.facilityId().equals(f.fac)?Optional.of(ZoneId.of("Africa/Douala")):Optional.empty(),clock);
  var handler=new ConsultationArrivalHttpHandler(new BearerAdmission(auth),f::scoped,a->new ConsultationJdbc(f.scoped(a)),
    (a,p,capability,at)->Optional.empty(),(a,p)->fail("no patient is named in this test"),null,zone,clock);
  server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  workers=Executors.newFixedThreadPool(2);server.setExecutor(workers);
  server.createContext("/api/v1/triage/consultation-arrivals",handler);server.start();
  url=URI.create("http://127.0.0.1:"+server.getAddress().getPort()+"/api/v1/triage/consultation-arrivals");
 }
 @AfterEach void stop(){if(server!=null)server.stop(0);if(workers!=null)workers.shutdownNow();}

 /** Registers a named arrival at the gate and answers the number it was given. */
 private int register(String token,UUID at,String name) throws Exception {
  String body="{\"commandId\":\""+UUID.randomUUID()+"\",\"pointId\":\""+at+"\",\"name\":\""+name+"\"}";
  var r=client.send(HttpRequest.newBuilder(url).header("Authorization","Bearer "+token).header("Content-Type","application/json")
    .POST(HttpRequest.BodyPublishers.ofString(body)).build(),HttpResponse.BodyHandlers.ofString());
  assertEquals(201,r.statusCode(),r.body());
  var m=java.util.regex.Pattern.compile("\"queueNumber\":(\\d+)").matcher(r.body());
  assertTrue(m.find(),r.body());
  return Integer.parseInt(m.group(1));
 }
 private String today(String token) throws Exception {
  var r=client.send(HttpRequest.newBuilder(url).header("Authorization","Bearer "+token).GET().build(),HttpResponse.BodyHandlers.ofString());
  assertEquals(200,r.statusCode(),r.body());
  return r.body();
 }
 private long lastNumber(UUID facility,LocalDate day) throws Exception {
  return SafetyPgFixture.count("SELECT COALESCE(max(last_number),0) FROM consultation_arrival_counters WHERE tenant_id=? AND facility_id=? AND service_day=?",f.tenant,facility,day);
 }

 @Test void anArrivalJustAfterLocalMidnightGetsTheFirstNumberOfTheNewDay() throws Exception {
  // 23:50 on 11 December at the hospital.
  assertEquals(1,register(CLERK,point,"Synthetic Evening One"));
  assertEquals(2,register(CLERK,point,"Synthetic Evening Two"));
  assertTrue(today(CLERK).contains("\"serviceDay\":\"2026-12-11\""));
  // 00:30 on 12 December at the hospital; still 11 December in UTC.
  clock.now=AFTER_LOCAL_MIDNIGHT;
  assertEquals(1,register(CLERK,point,"Synthetic Night One"));
  String list=today(CLERK);
  assertTrue(list.contains("\"serviceDay\":\"2026-12-12\""),list);
  assertTrue(list.contains("Synthetic Night One"),list);
  // Midnight empties no list: who is still waiting stays listed, under the number and the day they were given (setting openArrivalHours, 24 by default).
  assertTrue(list.contains("Synthetic Evening One")&&list.contains("Synthetic Evening Two"),list);
  assertEquals(3,list.split("\"arrivalId\"",-1).length-1,list);
  // A hospital that lists only the day's own arrivals sets it to 0.
  var manager=f.who(Set.of("consultation:manage"));
  new ConsultationArrivals(f.scoped(manager)).changeOption(manager,UUID.randomUUID(),0,ArrivalOption.OPEN_ARRIVAL_HOURS,0,"HOSPITAL_POLICY",clock.instant());
  String onlyToday=today(CLERK);
  assertTrue(onlyToday.contains("Synthetic Night One"),onlyToday);
  assertFalse(onlyToday.contains("Synthetic Evening"),onlyToday);
  assertEquals(2,lastNumber(f.fac,LocalDate.of(2026,12,11)));
  assertEquals(1,lastNumber(f.fac,LocalDate.of(2026,12,12)));
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM consultation_arrivals WHERE facility_id=? AND service_day=? AND queue_number=1 AND recorded_at=?",
   f.fac,LocalDate.of(2026,12,12),java.sql.Timestamp.from(AFTER_LOCAL_MIDNIGHT)));
 }

 @Test void aHospitalThatHasNotSetItsZoneKeepsTheDeploymentsDay() throws Exception {
  assertEquals(1,register(OTHER_CLERK,otherPoint,"Synthetic Evening One"));
  clock.now=AFTER_LOCAL_MIDNIGHT;
  // The same instant: this hospital is still on 11 December, so the numbers go on.
  assertEquals(2,register(OTHER_CLERK,otherPoint,"Synthetic Evening Two"));
  assertTrue(today(OTHER_CLERK).contains("\"serviceDay\":\"2026-12-11\""));
  clock.now=AFTER_UTC_MIDNIGHT;
  assertEquals(1,register(OTHER_CLERK,otherPoint,"Synthetic Night One"));
  assertTrue(today(OTHER_CLERK).contains("\"serviceDay\":\"2026-12-12\""));
  assertEquals(2,lastNumber(f.fac2,LocalDate.of(2026,12,11)));
  assertEquals(1,lastNumber(f.fac2,LocalDate.of(2026,12,12)));
 }

 @Test void theTwoHospitalsCountTheirDaysApart() throws Exception {
  clock.now=AFTER_LOCAL_MIDNIGHT;
  assertEquals(1,register(CLERK,point,"Synthetic Night One"));
  assertEquals(1,register(OTHER_CLERK,otherPoint,"Synthetic Evening One"));
  assertTrue(today(CLERK).contains("\"serviceDay\":\"2026-12-12\""));
  assertTrue(today(OTHER_CLERK).contains("\"serviceDay\":\"2026-12-11\""));
  assertEquals(1,lastNumber(f.fac,LocalDate.of(2026,12,12)));
  assertEquals(0,lastNumber(f.fac,LocalDate.of(2026,12,11)));
  assertEquals(1,lastNumber(f.fac2,LocalDate.of(2026,12,11)));
 }

 /** Reception reports: the uncapped day counts match the items on small data, leave the cancelled arrival out of the totals and bucket by local hour. */
 @Test void theDayCountsMatchTheListAndLeaveCancelledOut() throws Exception {
  clock.now=AFTER_LOCAL_MIDNIGHT; // 00:30 at the hospital (Africa/Douala), 23:30 UTC
  register(CLERK,point,"Synthetic Count One");register(CLERK,point,"Synthetic Count Two");register(CLERK,point,"Synthetic Count Three");
  String cancelId=SafetyPgFixture.str("SELECT arrival_id::text FROM consultation_arrivals WHERE facility_id=? AND declared_name='Synthetic Count Three'",f.fac);
  var cancel=client.send(HttpRequest.newBuilder(URI.create(url+"/"+cancelId+"/cancel")).header("Authorization","Bearer "+CLERK).header("Content-Type","application/json")
    .POST(HttpRequest.BodyPublishers.ofString("{\"expectedRevision\":1,\"reason\":\"synthetic left\"}")).build(),HttpResponse.BodyHandlers.ofString());
  assertEquals(200,cancel.statusCode(),cancel.body());
  String list=today(CLERK);
  assertEquals(3,list.split("\"arrivalId\"",-1).length-1,"the items still list every arrival, cancelled included");
  assertTrue(list.contains("\"truncated\":false"),list);
  // Unidentified gate arrivals are TO_CONFIRM; the cancelled one is REMOVED and left out of total, hour, channel and point.
  assertTrue(list.contains("\"total\":2"),list);
  assertTrue(list.contains("\"TO_CONFIRM\":2"),list);
  assertTrue(list.contains("\"REMOVED\":1"),list);
  assertTrue(list.contains("\"WAITING\":0"),list);
  assertTrue(list.contains("\"00\":2"),"the hour is the hospital's local hour, not UTC 23: "+list);
  assertTrue(list.contains("\"23\":0"),list);
  assertTrue(list.contains("\"byChannel\":{\"GATE\":2}"),list);
  assertTrue(list.contains("\"arrivals\":2,\"queued\":0,\"seen\":0"),list);
  // The other hospital's counts do not see these arrivals.
  assertTrue(today(OTHER_CLERK).contains("\"total\":0"));
 }

 /** Reception certification: the arrivals queue, a check-in at another hospital's point and a cancel of its arrival are refused or empty. */
 @Test void anotherHospitalSeesNoArrivalAndCannotCheckInAtOrCancelOne() throws Exception {
  String body="{\"commandId\":\""+UUID.randomUUID()+"\",\"pointId\":\""+point+"\",\"name\":\"Synthetic Douala Arrival\"}";
  var made=client.send(HttpRequest.newBuilder(url).header("Authorization","Bearer "+CLERK).header("Content-Type","application/json")
    .POST(HttpRequest.BodyPublishers.ofString(body)).build(),HttpResponse.BodyHandlers.ofString());
  assertEquals(201,made.statusCode(),made.body());
  var id=java.util.regex.Pattern.compile("\"arrivalId\":\"([0-9a-f-]{36})\"").matcher(made.body());
  assertTrue(id.find(),made.body());
  assertTrue(today(CLERK).contains("Synthetic Douala Arrival"));
  assertFalse(today(OTHER_CLERK).contains("Synthetic Douala Arrival"),"another hospital's queue does not show the arrival");
  // A check-in at the first hospital's point by the second hospital's clerk is refused and writes nothing.
  String foreign="{\"commandId\":\""+UUID.randomUUID()+"\",\"pointId\":\""+point+"\",\"name\":\"Synthetic Foreign Arrival\"}";
  var refused=client.send(HttpRequest.newBuilder(url).header("Authorization","Bearer "+OTHER_CLERK).header("Content-Type","application/json")
    .POST(HttpRequest.BodyPublishers.ofString(foreign)).build(),HttpResponse.BodyHandlers.ofString());
  assertEquals(404,refused.statusCode(),refused.body());
  assertTrue(refused.body().contains("not_found"),refused.body());
  assertEquals(0,SafetyPgFixture.count("SELECT count(*) FROM consultation_arrivals WHERE point_id=? AND facility_id=?",point,f.fac2));
  // Cancelling the first hospital's arrival from the second hospital answers not found and leaves it as it was.
  var cancel=client.send(HttpRequest.newBuilder(URI.create(url+"/"+id.group(1)+"/cancel")).header("Authorization","Bearer "+OTHER_CLERK).header("Content-Type","application/json")
    .POST(HttpRequest.BodyPublishers.ofString("{\"expectedRevision\":1,\"reason\":\"synthetic wrong hospital\"}")).build(),HttpResponse.BodyHandlers.ofString());
  assertEquals(404,cancel.statusCode(),cancel.body());
  assertEquals(0,SafetyPgFixture.count("SELECT count(*) FROM consultation_arrivals WHERE arrival_id=?::uuid AND state='CANCELLED'",id.group(1)));
 }

 /** Reception certification: another hospital's point list does not show this hospital's point, and it cannot edit, rotate or staff it. */
 @Test void anotherHospitalNeitherListsNorChangesThisHospitalsPoint() throws Exception {
  var otherManager=f.who(f.tenant,f.fac2,Set.of("consultation:manage"));
  var theirs=new ConsultationJdbc(f.scoped(otherManager));
  assertTrue(theirs.points().stream().noneMatch(p->p.pointId().equals(point)),"another hospital's point list does not show it");
  assertTrue(theirs.points().stream().anyMatch(p->p.pointId().equals(otherPoint)),"it lists its own");
  assertTrue(theirs.point(point).isEmpty());
  for(Runnable r:List.<Runnable>of(
    ()->theirs.update(otherManager,point,1,"Taken","Pris","",false,clock.instant()),
    ()->theirs.rotate(otherManager,point,1,clock.instant()),
    ()->theirs.assign(otherManager,point,new ConsultationJdbc.Staff(otherManager.actorId(),"DOCTOR","Synthetic Doctor"),clock.instant())))
   assertEquals("not_found",assertThrows(ConsultationJdbc.Refused.class,r::run).code());
  var home=new ConsultationJdbc(f.scoped(f.who(Set.of("consultation:manage")))).point(point).orElseThrow();
  assertTrue(home.active());assertEquals(1,home.revision());assertEquals("Consultation",home.nameEn());
 }
}
