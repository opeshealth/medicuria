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
  assertFalse(list.contains("Synthetic Evening"),list);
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
}
