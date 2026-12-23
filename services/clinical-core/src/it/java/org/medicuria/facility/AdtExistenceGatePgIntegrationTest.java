package org.medicuria.facility;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.http.BearerAdmission;
import org.medicuria.longitudinal.ClinicalCaseCore.Stage;
import org.medicuria.registration.PatientExistence;
import org.medicuria.registration.PatientIdentityJdbc;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.facility.AdtWorkflowPgIntegrationTest.*;

/** M04 gap G9: ADT consent and outcome intake behind the M01 patient gate, on real PostgreSQL 18.6 as the restricted runtime role. Synthetic data only. */
final class AdtExistenceGatePgIntegrationTest {
 private static final Set<String> STAFF=Set.of("patient:read","bed:read","adt:consent:record","adt:outcome:propose");
 private static final Set<String> NO_PATIENT_READ=Set.of("bed:read","adt:consent:record","adt:outcome:propose");
 private static final Set<String> CHECKER=Set.of("patient:read","bed:read","adt:outcome:confirm");
 private static final Set<String> MAKER=Set.of("patient:read","patient:merge-request");
 private static final Set<String> DECIDER=Set.of("patient:read","patient:merge-decide");
 private static final GatedPlacementGuard.PatientGate REAL=(a,p)->new PatientExistence(scoped(a)::open).requireActive(a,p);
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),tenant2=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID(),fac3=UUID.randomUUID();
 private final Instant now=Instant.now().truncatedTo(ChronoUnit.SECONDS);
 private final FakeGateway gateway=new FakeGateway();

 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private void fixtures()throws SQLException{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   for(UUID t:List.of(tenant,tenant2))exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",t,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"G1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"G2-"+fac2);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant2,cell,fac3,"G3-"+fac3);
  }
 }
 private TrustedAccessContext who(Set<String> caps){return new TrustedAccessContext(tenant,fac,UUID.randomUUID(),caps,Set.of());}
 private UUID patient(UUID t,UUID f)throws SQLException{
  UUID p=UUID.randomUUID();
  try(Connection c=admin()){exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",t,p,f);}
  return p;
 }
 private UUID patient()throws SQLException{return patient(tenant,fac);}
 private void merge(UUID source,UUID target){
  var maker=who(MAKER);var decider=who(DECIDER);UUID req=UUID.randomUUID();
  new PatientIdentityJdbc(scoped(maker)::open).requestMerge(maker,UUID.randomUUID(),req,source,target,"duplicate-review-g9",Instant.now());
  new PatientIdentityJdbc(scoped(decider)::open).decideMerge(decider,UUID.randomUUID(),req,true,"CONFIRMED_SAME",Instant.now());
 }
 private UUID encounter(UUID p){UUID e=UUID.randomUUID();gateway.set(e,p,Stage.ACTIVE,true,null,false,false);return e;}
 private AdtWorkflowJdbc adt(TrustedAccessContext a){return new AdtWorkflowJdbc(scoped(a),gateway,REAL).dischargePayment((x,p,e)->new DischargePaymentClearance.Answer("PAID",true,"account:synthetic"));}
 private static void refused(String code,Runnable r){assertEquals(code,assertThrows(BedOccupancyJdbc.Refused.class,r::run).code());}
 private void nothingWritten(UUID enc)throws SQLException{
  assertEquals(0L,count("SELECT count(*) FROM admission_consents WHERE encounter_id=?",enc),"no consent row");
  assertEquals(0L,count("SELECT count(*) FROM encounter_outcomes WHERE encounter_id=?",enc),"no outcome row");
 }
 private void bothRefused(String code,TrustedAccessContext a,UUID p)throws SQLException{
  UUID enc=encounter(p);long outbox=count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=?",a.tenantId());
  refused(code,()->adt(a).recordConsent(a,UUID.randomUUID(),enc,p,"GRANTED","PATIENT","CONSENT-FORM #G-1",now));
  refused(code,()->adt(a).proposeOutcome(a,UUID.randomUUID(),enc,p,"LEFT_AGAINST_ADVICE","synthetic reason",now));
  nothingWritten(enc);
  assertEquals(outbox,count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=?",a.tenantId()),"no outbox event");
 }

 @Test void liveIdentityIsAcceptedThroughTheGate()throws Exception{
  ready();fixtures();var a=who(STAFF);UUID p=patient(),enc=encounter(p);
  assertFalse(adt(a).recordConsent(a,UUID.randomUUID(),enc,p,"GRANTED","PATIENT","CONSENT-FORM #G-2",now));
  assertEquals("PROPOSED",adt(a).proposeOutcome(a,UUID.randomUUID(),enc,p,"LEFT_AGAINST_ADVICE","synthetic reason",now).status());
 }
 @Test void mergedUnknownAndForeignPatientsAreRefusedAndNothingIsWritten()throws Exception{
  ready();fixtures();var a=who(STAFF);
  UUID absorbed=patient(),survivor=patient();merge(absorbed,survivor);
  bothRefused("patient_merged",a,absorbed);
  bothRefused("not_found",a,UUID.randomUUID());
  bothRefused("not_found",a,patient(tenant,fac2));
  bothRefused("not_found",a,patient(tenant2,fac3));
 }
 @Test void wrongRoleIsRefusedAndNothingIsWritten()throws Exception{
  ready();fixtures();UUID p=patient();
  bothRefused("permission_denied",who(NO_PATIENT_READ),p);
  bothRefused("permission_denied",who(Set.of("patient:read")),p);
 }
 @Test void aRetryAfterAMergeReplaysTheRecordedCommandAndANewCommandIsRefused()throws Exception{
  ready();fixtures();var a=who(STAFF);UUID p=patient(),q=patient(),enc=encounter(p),consent=UUID.randomUUID(),propose=UUID.randomUUID();
  assertFalse(adt(a).recordConsent(a,consent,enc,p,"GRANTED","PATIENT","CONSENT-FORM #G-3",now));
  var first=adt(a).proposeOutcome(a,propose,enc,p,"LEFT_AGAINST_ADVICE","synthetic reason",now);
  merge(p,q);
  assertTrue(adt(a).recordConsent(a,consent,enc,p,"GRANTED","PATIENT","CONSENT-FORM #G-3",now),"replay");
  var again=adt(a).proposeOutcome(a,propose,enc,p,"LEFT_AGAINST_ADVICE","synthetic reason",now);
  assertTrue(again.replayed());assertEquals(first.outcomeId(),again.outcomeId());
  refused("patient_merged",()->adt(a).recordConsent(a,UUID.randomUUID(),enc,p,"WITHDRAWN","PATIENT","CONSENT-FORM #G-4",now));
  assertEquals(1L,count("SELECT count(*) FROM admission_consents WHERE encounter_id=?",enc));
  assertEquals(1L,count("SELECT count(*) FROM encounter_outcomes WHERE encounter_id=?",enc));
  // Settling a proposal accepted before the merge is not intake: it must stay possible, or the bed held by the absorbed encounter could never be released.
  var checker=who(CHECKER);
  assertEquals("CONFIRMED",adt(checker).confirmOutcome(checker,UUID.randomUUID(),first.outcomeId(),now).status());
 }
 @Test void aMergeCommittedAfterTheGateAnsweredIsStillRefused()throws Exception{
  ready();fixtures();var a=who(STAFF);UUID p=patient(),q=patient(),enc=encounter(p);
  GatedPlacementGuard.PatientGate mergeInTheWindow=(actor,patient)->{REAL.requireActive(actor,patient);merge(p,q);};
  refused("patient_merged",()->new AdtWorkflowJdbc(scoped(a),gateway,mergeInTheWindow).recordConsent(a,UUID.randomUUID(),enc,p,"GRANTED","PATIENT","CONSENT-FORM #G-5",now));
  nothingWritten(enc);
 }
 @Test void concurrentRetriesOfOneCommandWriteOnce()throws Exception{
  ready();fixtures();var a=who(STAFF);UUID p=patient(),enc=encounter(p),consent=UUID.randomUUID(),propose=UUID.randomUUID();
  var pool=Executors.newFixedThreadPool(8);var go=new CountDownLatch(1);
  try{
   List<Future<String>> all=new ArrayList<>();
   for(int i=0;i<8;i++){all.add(pool.submit(()->{go.await();
     try{return adt(a).recordConsent(a,consent,enc,p,"GRANTED","PATIENT","CONSENT-FORM #G-6",now)?"replay":"created";}catch(BedOccupancyJdbc.Refused r){return r.code();}}));
    all.add(pool.submit(()->{go.await();
     try{return adt(a).proposeOutcome(a,propose,enc,p,"LEFT_AGAINST_ADVICE","synthetic reason",now).replayed()?"replay":"created";}catch(BedOccupancyJdbc.Refused r){return r.code();}}));}
   go.countDown();
   List<String> out=new ArrayList<>();for(var f:all)out.add(f.get(60,TimeUnit.SECONDS));
   assertEquals(2L,out.stream().filter("created"::equals).count(),out.toString());
   assertTrue(Set.of("created","replay","conflict","outcome_exists").containsAll(new HashSet<>(out)),out.toString());
   assertEquals(1L,count("SELECT count(*) FROM admission_consents WHERE encounter_id=?",enc));
   assertEquals(1L,count("SELECT count(*) FROM encounter_outcomes WHERE encounter_id=?",enc));
  }finally{pool.shutdownNow();}
 }
 @Test void theWireAnswerDoesNotDistinguishUnknownFromForeign()throws Exception{
  ready();fixtures();UUID staff=UUID.randomUUID(),noRead=UUID.randomUUID();
  Map<String,UUID> actors=Map.of("t-staff-000000000000000000000000",staff,"t-noread-00000000000000000000000",noRead);
  Map<UUID,Set<String>> caps=Map.of(staff,STAFF,noRead,NO_PATIENT_READ);Instant t=Instant.now();
  var session=new TrustedSessionAdmission(tok->{UUID x=actors.get(tok);return x==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",x,tenant,fac,t.minusSeconds(60),t.plusSeconds(600),true,false));},
   id->Optional.of(new TrustedSessionAdmission.Privileges(caps.get(id.actor()),Set.of(),true,true)),"synthetic-issuer","medicuria-tests");
  var server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  BedOccupancyHttpHandler.ScopedConnections sc=a->scoped(a);
  server.createContext("/api/v1/clinical/adt",new AdtWorkflowHttpHandler(new BearerAdmission(session),sc,Clock.systemUTC(),gateway,REAL));
  server.start();
  try{
   URI base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());var client=HttpClient.newHttpClient();
   UUID absorbed=patient(),survivor=patient();merge(absorbed,survivor);
   UUID unknown=UUID.randomUUID(),otherFacility=patient(tenant,fac2),otherTenant=patient(tenant2,fac3);
   var bodies=new HashSet<String>();
   for(UUID p:List.of(unknown,otherFacility,otherTenant)){var r=consent(client,base,"t-staff-000000000000000000000000",p);assertEquals(404,r.statusCode(),r.body());bodies.add(r.body());}
   assertEquals(1,bodies.size(),"one answer for unknown, other facility and other tenant: "+bodies);
   var merged=consent(client,base,"t-staff-000000000000000000000000",absorbed);
   assertEquals(409,merged.statusCode(),merged.body());assertTrue(merged.body().contains("patient_merged"));assertFalse(merged.body().contains(survivor.toString()),"merge target never exposed");
   assertEquals(403,consent(client,base,"t-noread-00000000000000000000000",survivor).statusCode());
  }finally{server.stop(0);}
 }
 private HttpResponse<String> consent(HttpClient client,URI base,String token,UUID p)throws Exception{
  UUID enc=encounter(p);
  String body="{\"commandId\":\""+UUID.randomUUID()+"\",\"patientId\":\""+p+"\",\"decision\":\"GRANTED\",\"basis\":\"PATIENT\",\"evidenceRef\":\"CONSENT-FORM #G-7\"}";
  return client.send(HttpRequest.newBuilder(base.resolve("/api/v1/clinical/adt/encounters/"+enc+"/consent")).header("Authorization","Bearer "+token).header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString(body)).build(),HttpResponse.BodyHandlers.ofString());
 }
 /** Runs without a database: no constructor can omit the gate and the production root must pass the real one. */
 @Test void theGateCannotBeOmittedOnTheProductionPath()throws Exception{
  for(var c:List.of(AdtWorkflowJdbc.class,AdtWorkflowHttpHandler.class))for(var k:c.getConstructors())
   assertTrue(Arrays.asList(k.getParameterTypes()).contains(GatedPlacementGuard.PatientGate.class),k.toString());
  assertThrows(NullPointerException.class,()->new AdtWorkflowJdbc(()->null,EncounterAdmissionGateway.FAIL_CLOSED,null));
  String root=Files.readString(Path.of("src/main/java/org/medicuria/production/ProductionCompositionRoot.java"));
  assertTrue(root.contains("new AdtWorkflowHttpHandler(bearer,beds,clock,encounters,patientGate)"));
  // A new visit also needs a living patient: the gate is the stricter one, which checks that the patient exists too.
  assertTrue(root.contains("new LongitudinalJdbcProvisioning(clinical,longitudinalKeys),livingPatients,clock)"),"aggregate provisioning stays gated");
  assertTrue(root.contains("new PatientExistence(()->scoped.open(a)).requireLiving(a,p)"));
  assertTrue(root.contains("new GatedPlacementGuard(encounters,clock,patientGate)"));
  assertTrue(root.contains("new PatientExistence(()->scoped.open(a)).requireActive(a,p)"));
  assertFalse(root.contains("PatientGate.NONE"));
 }
}
