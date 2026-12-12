package org.medicuria.triage;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.http.BearerAdmission;
import org.medicuria.safety.ContentJson;
import org.medicuria.safety.SafetyPgFixture;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedClinicalAccessEvidence;
import org.medicuria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

/** Synthetic worklist load test. Scope, consent and acuity responses are controlled independently. */
class ConsultationQueueOrderingPgIntegrationTest {
 private static final String TOKEN="SYNTHETIC_CONSULTATION_RANK_0123456789";
 private final SafetyPgFixture fixture=new SafetyPgFixture();
 private final Instant now=Instant.now();
 private final Set<UUID> permitted=java.util.concurrent.ConcurrentHashMap.newKeySet();
 private final Set<UUID> deniedConsent=java.util.concurrent.ConcurrentHashMap.newKeySet();
 private final UUID reader=UUID.randomUUID();
 private final Set<String> caps=Set.of("triage:read","triage:queue");
 private final TriageAcuityPolicy policy=new TriageAcuityPolicy(UUID.randomUUID(),1,List.of(
   new TriageAcuityPolicy.Label("SYN-HIGH",1,"Test high","Test haut",null),
   new TriageAcuityPolicy.Label("SYN-LOW",2,"Test low","Test bas",null)));

 private UUID add(ConsultationJdbc store,TrustedAccessContext actor,UUID point,String priority,boolean emergency,int seconds) {
  // A queue entry names a registered patient (V502), as every real one does.
  UUID patient;
  try{patient=fixture.patient(actor.tenantId(),fixture.fac);}catch(java.sql.SQLException e){throw new IllegalStateException(e);}
  store.enqueue(actor,new ConsultationJdbc.NewEntry(patient,point,"TRIAGE",UUID.randomUUID(),null,priority,emergency,null),now.plusSeconds(seconds));
  permitted.add(patient);
  return patient;
 }

 private HttpServer start() throws Exception {
  var session=new TrustedSessionAdmission(
    token->TOKEN.equals(token)?Optional.of(new TrustedSessionAdmission.VerifiedIdentity("queue-fixture","queue-tests",reader,fixture.tenant,fixture.fac,now.minusSeconds(60),now.plusSeconds(1800),true,false)):Optional.empty(),
    id->Optional.of(new TrustedSessionAdmission.Privileges(caps,Set.copyOf(permitted),true,true)),"queue-fixture","queue-tests");
  var handler=new ConsultationHttpHandler(new BearerAdmission(session),a->new ConsultationJdbc(fixture.scoped(a)),
    (a,p,cap,t)->deniedConsent.contains(p)?Optional.empty():Optional.of(new TrustedClinicalAccessEvidence(a.tenantId(),a.facilityId(),a.actorId(),p,t.minusSeconds(60),t.plusSeconds(600),true,true,true,true,true,true,true,a.capabilities())),
    (a,p)->{},a->Optional.of(policy),Clock.systemUTC());
  var server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  server.createContext("/",handler);
  server.start();
  return server;
 }

 private Map<String,Object> read(HttpServer server,UUID point) throws Exception {
  var uri=URI.create("http://127.0.0.1:"+server.getAddress().getPort()+"/api/v1/triage/consultation-queue"+(point==null?"":"?pointId="+point));
  var response=HttpClient.newHttpClient().send(HttpRequest.newBuilder(uri).header("Authorization","Bearer "+TOKEN).GET().build(),HttpResponse.BodyHandlers.ofString());
  assertEquals(200,response.statusCode(),response.body());
  return ContentJson.object(ContentJson.parse(response.body().getBytes(java.nio.charset.StandardCharsets.UTF_8)));
 }
 private static List<String> patientIds(Map<String,Object> response) {
  return ((List<?>)response.get("entries")).stream().map(row->((Map<?,?>)row).get("patientId").toString()).toList();
 }

 @Test void assignedPointRemainsReachableBeyondSixtyRooms() throws Exception {
  assumeTrue(SafetyPgFixture.enabled());
  fixture.base();
  var actor=new TrustedAccessContext(fixture.tenant,fixture.fac,reader,caps,Set.of());
  var store=new ConsultationJdbc(fixture.scoped(actor));
  for(int i=0;i<60;i++)store.create(actor,UUID.randomUUID(),"ROOM_"+i,"First "+i,"Salle "+i,"",now);
  var last=store.create(actor,UUID.randomUUID(),"ROOM_LAST","Last room","Dernière salle","",now);
  store.assign(actor,last.pointId(),new ConsultationJdbc.Staff(reader,"DOCTOR","Synthetic reader"),now);
  UUID patient=add(store,actor,last.pointId(),null,false,0);
  assertEquals(last.pointId(),store.byToken(last.qrToken()).orElseThrow().pointId());
  var server=start();
  try {
   assertEquals(List.of(patient.toString()),patientIds(read(server,null)));
   assertEquals(List.of(patient.toString()),patientIds(read(server,last.pointId())));
   permitted.clear();
   var empty=read(server,last.pointId());
   assertEquals(List.of(),patientIds(empty));
   assertEquals(1,((java.math.BigDecimal)empty.get("hidden")).intValueExact());
   assertEquals(false,empty.get("truncated"));
  } finally {server.stop(0);}
 }

 @Test void pageLimitAppliesAfterClinicalPriorityAndVisibility() throws Exception {
  assumeTrue(SafetyPgFixture.enabled());
  fixture.base();
  var actor=new TrustedAccessContext(fixture.tenant,fixture.fac,reader,caps,Set.of());
  var store=new ConsultationJdbc(fixture.scoped(actor));
  UUID point=store.create(actor,UUID.randomUUID(),"QUEUE_TEST","Test A","Test A","",now).pointId();
  UUID other=store.create(actor,UUID.randomUUID(),"QUEUE_OTHER","Test B","Test B","",now).pointId();
  List<UUID> older=new ArrayList<>();
  for(int i=0;i<202;i++)older.add(add(store,actor,point,"SYN-LOW",false,i));
  UUID high=add(store,actor,point,"SYN-HIGH",false,203);
  UUID emergency=add(store,actor,point,null,true,204);
  UUID noConsent=add(store,actor,point,"SYN-HIGH",true,205);
  deniedConsent.add(noConsent);
  UUID otherPatient=add(store,actor,other,"SYN-HIGH",true,206);
  var server=start();
  try {
   var wide=read(server,point);
   permitted.clear();
   permitted.add(high);
   permitted.add(noConsent);
   var narrow=read(server,point);
   var wideIds=patientIds(wide);
   assertAll(
     ()->assertEquals(100,wideIds.size()),
     ()->assertEquals(List.of(emergency.toString(),high.toString(),older.getFirst().toString()),wideIds.subList(0,3)),
     ()->assertFalse(wideIds.contains(otherPatient.toString())),
     ()->assertFalse(wideIds.contains(noConsent.toString())),
     ()->assertEquals(true,wide.get("truncated")),
     ()->assertEquals(1,((java.math.BigDecimal)wide.get("hidden")).intValueExact()),
     ()->assertEquals(List.of(high.toString()),patientIds(narrow)),
     ()->assertEquals(false,narrow.get("truncated")),
     ()->assertEquals(204,((java.math.BigDecimal)narrow.get("hidden")).intValueExact()));
  } finally {server.stop(0);}
 }
}
