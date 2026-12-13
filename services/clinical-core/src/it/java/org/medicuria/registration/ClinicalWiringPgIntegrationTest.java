package org.medicuria.registration;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.postgresql.ds.PGSimpleDataSource;
import org.medicuria.facility.BedProjectionOutbox;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.http.BearerAdmission;
import org.medicuria.security.TrustedSessionAdmission;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedClinicalAccessEvidence;
import org.medicuria.triage.*;
import static org.junit.jupiter.api.Assertions.*;

/** Reviewed unmerge (V140/R140), the composition-root outbox runner and the M03-S01 facility queue on REAL PostgreSQL 18.6 as restricted roles. Synthetic data only. */
final class ClinicalWiringPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static PGSimpleDataSource runtimeSource(){var d=new PGSimpleDataSource();d.setUrl(env("MEDICURIA_CC_TEST_JDBC_URL"));d.setUser(env("MEDICURIA_CC_TEST_DB_USER"));d.setPassword(env("MEDICURIA_CC_TEST_DB_PASSWORD"));return d;}
 private static final SecretKey KEY=new SecretKeySpec(new byte[32],"AES");
 private static final TriageJdbcPersistence.KeyResolver KEYS=new TriageJdbcPersistence.KeyResolver(){
  public SecretKey activeKey(){return KEY;} public SecretKey resolve(String id){return KEY;} public String activeId(){return "kms-dev-test-01";}};
 private static final Set<String> REG=Set.of("patient:register","patient:read","patient:identity-review","patient:identity-verify","patient:merge-request","patient:merge-decide");
 private static final Set<String> TRI=Set.of("triage:intake","triage:read","triage:queue");
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final Instant now=Instant.now();
 private final TrustedAccessContext maker=who(fac),checker=who(fac);

 private TrustedAccessContext who(UUID facility){return new TrustedAccessContext(tenant,facility,UUID.randomUUID(),REG,Set.of());}
 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private String text(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){return r.next()?r.getString(1):null;}}}
 private RegistrationJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private PatientIdentityJdbc svc(TrustedAccessContext a){return new PatientIdentityJdbc(scoped(a));}
 private void fixtures()throws SQLException{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"W1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"W2-"+fac2);
  }
 }
 private UUID register(TrustedAccessContext a,String name)throws Exception{
  var draft=new RegistrationDraft(name,LocalDate.of(1990,5,17),null,RegistrationDraft.BirthInformation.KNOWN,"en",true,RegistrationDraft.AdministrativeSex.FEMALE);
  var cmd=new RegistrationCommand(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),new byte[32],draft,now);
  assertEquals(RegistrationJdbc.State.COMMITTED,new RegistrationJdbc(scoped(a)).create(a,cmd,true,true,true,false,now).state());
  return cmd.patientId();
 }
 private UUID merged(UUID source,UUID target){
  UUID req=UUID.randomUUID();
  svc(maker).requestMerge(maker,UUID.randomUUID(),req,source,target,"evidence-ref-merge",now);
  svc(checker).decideMerge(checker,UUID.randomUUID(),req,true,"CONFIRMED_SAME",now);
  return req;
 }
 private static String refused(Runnable r){return assertThrows(PatientIdentityJdbc.Refused.class,r::run).code();}
 private PatientMergeReversal rev(TrustedAccessContext a){return new PatientMergeReversal(scoped(a));}
 private String digest(UUID source){return (String)rev(maker).preview(maker,source).get("impactDigest");}
 private UUID requestUnmerge(UUID source){return rev(maker).request(maker,UUID.randomUUID(),UUID.randomUUID(),source,"evidence-ref-unmerge",digest(source),now).requestId();}

 @Test void aReviewedUnmergeRestoresTheIdentityAndKeepsTheLineage()throws Exception{
  ready();fixtures();
  UUID src=register(maker,"Unmerge Source"),tgt=register(maker,"Unmerge Target");
  assertEquals("not_merged",refused(()->requestUnmerge(src)),"only a merged patient can be unmerged");
  UUID merge=merged(src,tgt);
  assertEquals("invalid_evidence",refused(()->rev(maker).request(maker,UUID.randomUUID(),UUID.randomUUID(),src,"x","0".repeat(64),now)));
  var reader=new TrustedAccessContext(tenant,fac,UUID.randomUUID(),Set.of("patient:read"),Set.of());
  assertEquals("permission_denied",refused(()->rev(reader).request(reader,UUID.randomUUID(),UUID.randomUUID(),src,"evidence-ref-unmerge","0".repeat(64),now)));
  UUID command=UUID.randomUUID();String impact=digest(src);
  UUID request=rev(maker).request(maker,command,UUID.randomUUID(),src,"evidence-ref-unmerge",impact,now).requestId();
  assertEquals(request,rev(maker).request(maker,command,UUID.randomUUID(),src,"evidence-ref-unmerge",impact,now).requestId(),"a replay returns the original request");
  assertEquals(1L,count("SELECT count(*) FROM patient_unmerge_requests WHERE source_patient_id=?",src));
  assertEquals("MERGED",text("SELECT identity_status FROM patient_master_index WHERE patient_id=?",src),"a request changes nothing");
  var queue=svc(checker).mergeQueue(checker);
  assertEquals(1,((List<?>)queue.get("unmerges")).size(),"a decider sees the request in the queue");
  assertEquals("maker_checker_same_person",refused(()->rev(maker).decide(maker,UUID.randomUUID(),request,true,"WRONG_PERSON","0".repeat(64),now)));
  assertEquals("stale_impact_preview",refused(()->rev(checker).decide(checker,UUID.randomUUID(),request,true,"WRONG_PERSON","0".repeat(64),now)));
  var out=rev(checker).decide(checker,UUID.randomUUID(),request,true,"WRONG_PERSON",impact,now);
  assertFalse(out.replayed());
  assertEquals("PROVISIONAL",text("SELECT identity_status FROM patient_master_index WHERE patient_id=?",src));
  assertNull(text("SELECT merged_into_patient_id FROM patient_master_index WHERE patient_id=?",src));
  assertEquals("already_decided",refused(()->rev(checker).decide(checker,UUID.randomUUID(),request,true,"WRONG_PERSON","0".repeat(64),now)));
  assertEquals(1L,count("SELECT count(*) FROM patient_identity_events WHERE patient_id=? AND event_kind='UNMERGE_APPROVED'",src));
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='patient.unmerged'",src));
  var lineage=svc(checker).lineage(checker,src);
  assertEquals(1,((List<?>)lineage.get("merges")).size(),"the original merge stays on record");
  assertEquals(1,((List<?>)lineage.get("unmerges")).size());
  assertEquals(merge.toString(),((Map<?,?>)((List<?>)lineage.get("unmerges")).get(0)).get("mergeRequestId"));
  // After a reversal a new, separately reviewed merge is still possible.
  merged(src,tgt);
  assertEquals("MERGED",text("SELECT identity_status FROM patient_master_index WHERE patient_id=?",src));
 }

 @Test void aRejectedUnmergeLeavesTheMergeInPlace()throws Exception{
  ready();fixtures();
  UUID src=register(maker,"Reject Source"),tgt=register(maker,"Reject Target");merged(src,tgt);
  UUID request=requestUnmerge(src);
  rev(checker).decide(checker,UUID.randomUUID(),request,false,"EVIDENCE_INSUFFICIENT",null,now);
  assertEquals("MERGED",text("SELECT identity_status FROM patient_master_index WHERE patient_id=?",src));
  assertEquals(tgt.toString(),text("SELECT merged_into_patient_id::text FROM patient_master_index WHERE patient_id=?",src));
 }

 @Test void theDatabaseStillRefusesLeavingMergedWithoutAnApprovedUnmerge()throws Exception{
  ready();fixtures();
  UUID src=register(maker,"Guard Source"),tgt=register(maker,"Guard Target");merged(src,tgt);
  var denied=assertThrows(SQLException.class,()->{try(Connection c=admin()){exec(c,"UPDATE patient_master_index SET identity_status='PROVISIONAL',merged_into_patient_id=NULL,revision=revision+1 WHERE patient_id=?",src);}});
  assertEquals("23514",denied.getSQLState(),"without an approved unmerge MERGED stays terminal, even for the owner");
  requestUnmerge(src);
  assertThrows(SQLException.class,()->{try(Connection c=admin()){exec(c,"UPDATE patient_master_index SET identity_status='PROVISIONAL',merged_into_patient_id=NULL,revision=revision+1 WHERE patient_id=?",src);}},"a pending request is not an approval");
 }

 @Test void anApprovedMergeThatWasUnmergedCannotAuthorizeAnotherMerge()throws Exception{
  ready();fixtures();
  UUID src=register(maker,"Reuse Source"),tgt=register(maker,"Reuse Target");merged(src,tgt);
  rev(checker).decide(checker,UUID.randomUUID(),requestUnmerge(src),true,"WRONG_PERSON",digest(src),now);
  var denied=assertThrows(SQLException.class,()->{try(Connection c=admin()){exec(c,"UPDATE patient_master_index SET identity_status='MERGED',merged_into_patient_id=?,revision=revision+1 WHERE patient_id=?",tgt,src);}});
  assertEquals("23514",denied.getSQLState());
 }

 @Test void aStaleUnmergeBasisIsRefusedAndOtherFacilitiesSeeNothing()throws Exception{
  ready();fixtures();
  UUID src=register(maker,"Scope Source"),tgt=register(maker,"Scope Target");merged(src,tgt);
  UUID request=requestUnmerge(src);
  var outsider=who(fac2);
  assertEquals("not_found",refused(()->rev(outsider).decide(outsider,UUID.randomUUID(),request,true,"WRONG_PERSON","0".repeat(64),now)),"RLS hides another facility's request");
  assertEquals("not_found",refused(()->svc(outsider).lineage(outsider,src)));
  assertEquals(0,((List<?>)svc(outsider).mergeQueue(outsider).get("unmerges")).size());
 }

 @Test void theRunnerProjectsBedEventsAndLeavesEventsWithoutAConsumerPending()throws Exception{
  ready();fixtures();
  UUID bed=UUID.randomUUID(),bedEvent=UUID.randomUUID(),patientEvent=UUID.randomUUID();
  try(Connection c=admin()){
   exec(c,"UPDATE clinical_outbox SET delivered_at=now() WHERE delivered_at IS NULL AND dead_lettered_at IS NULL");
   for(Object[] e:List.of(new Object[]{bedEvent,"bed",bed,"bed.assigned"},new Object[]{patientEvent,"patient",UUID.randomUUID(),"patient.merged"}))
    exec(c,"INSERT INTO clinical_outbox(tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload,created_at) VALUES(?,?,?,?,?,1,?,1,?,'{\"k\":1}'::jsonb,?)",
     tenant,fac,e[0],e[1],e[2],e[3],UUID.randomUUID(),Timestamp.from(now.minusSeconds(60)));
  }
  var runner=BedProjectionOutbox.runner(runtimeSource(),()->{
   Connection c=DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),Optional.ofNullable(env("MEDICURIA_CC_TEST_DISPATCHER_USER")).orElse("medicuria_outbox_dispatcher"),Optional.ofNullable(env("MEDICURIA_CC_TEST_DISPATCHER_PASSWORD")).orElse("cc-ci-only"));
   c.setAutoCommit(false);return c;},Clock.systemUTC());
  var round=runner.runOnce();
  assertEquals(1,round.delivered(),round.toString());assertEquals(0,round.failed(),round.toString());
  assertEquals("bed.assigned",text("SELECT last_event_type FROM bed_state_projection WHERE tenant_id=? AND facility_id=? AND bed_id=?",tenant,fac,bed));
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE event_id=? AND delivered_at IS NOT NULL",bedEvent));
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE event_id=? AND delivered_at IS NULL AND dead_lettered_at IS NULL AND delivery_attempts=0",patientEvent),"no consumer: neither delivered nor burning retries");
  assertEquals(0,runner.runOnce().delivered(),"a delivered event is not sent again");
 }

 private static final String TOKEN="MEDICURIA_WIRING_TEST_TOKEN_0123456789",OTHER="MEDICURIA_WIRING_OTHER_TOKEN_0123456789";
 private final HttpClient client=HttpClient.newHttpClient();
 private TrustedClinicalAccessEvidence evidence(TrustedAccessContext a,UUID patient){Instant n=Instant.now();return new TrustedClinicalAccessEvidence(a.tenantId(),a.facilityId(),a.actorId(),patient,n.minusSeconds(600),n.plusSeconds(600),true,true,true,true,true,true,true,a.capabilities());}
 private TriageCommandCoordinator.PatientGate gate(){return new TriagePatientGate(a->new PatientExistence(scoped(a)))::requireActive;}
 private HttpResponse<String> queue(int port,String token,String query)throws Exception{
  return client.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+TriageFacilityQueueHttpHandler.PATH+query)).header("Authorization","Bearer "+token).GET().build(),HttpResponse.BodyHandlers.ofString());
 }

 @Test void theFacilityQueueListsOnlyScopedPatientsWithEvidence()throws Exception{
  ready();fixtures();
  var reg=who(fac);
  UUID withEvidence=register(reg,"Queue Evidence"),noEvidence=register(reg,"Queue None"),outOfScope=register(reg,"Queue Out");
  Set<UUID> scope=Set.of(withEvidence,noEvidence);
  var nurse=new TrustedAccessContext(tenant,fac,UUID.randomUUID(),TRI,Set.of(withEvidence,noEvidence,outOfScope));
  var port=new TriageJdbcPersistence(runtimeSource(),KEYS);
  var coordinator=new TriageCommandCoordinator(port,gate());
  Map<UUID,UUID> caseOf=new HashMap<>();
  for(UUID p:nurse.permittedPatientIds()){
   UUID id=UUID.randomUUID();caseOf.put(p,id);Instant n=Instant.now();
   coordinator.arrive(nurse,evidence(nurse,p),new TriagePersistencePort.Scope(tenant,fac,p,id),new TriageCommand(UUID.randomUUID(),nurse.actorId(),n,0,"r"),null);
  }
  assertEquals(List.of(caseOf.get(withEvidence)),port.caseIds(tenant,fac,withEvidence,10));
  assertEquals(List.of(),port.caseIds(tenant,fac2,withEvidence,10),"another facility's scope sees no case");
  Map<String,UUID> actors=Map.of(TOKEN,nurse.actorId(),OTHER,UUID.randomUUID());
  var session=new TrustedSessionAdmission(t->{UUID a=actors.get(t);return a==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",a,tenant,fac,now.minusSeconds(60),now.plusSeconds(600),true,false));},
   id->Optional.of(id.actor().equals(nurse.actorId())?new TrustedSessionAdmission.Privileges(TRI,scope,true,true):new TrustedSessionAdmission.Privileges(Set.of("patient:read"),scope,true,true)),"synthetic-issuer","medicuria-tests");
  org.medicuria.longitudinal.LongitudinalHttpHandler.ClinicalEvidenceSource source=(a,p,c,t)->p.equals(withEvidence)?Optional.of(evidence(a,p)):Optional.empty();
  var handler=new TriageFacilityQueueHttpHandler(new BearerAdmission(session),source,port::caseIdsByPatient,new TriageAuthenticatedReadGateway(port),Clock.systemUTC());
  HttpServer server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);server.createContext("/",handler);server.start();
  try{
   int p=server.getAddress().getPort();
   var ok=queue(p,TOKEN,"?view=ARRIVALS_SINCE&after="+now.minusSeconds(3600).truncatedTo(java.time.temporal.ChronoUnit.SECONDS));
   assertEquals(200,ok.statusCode(),ok.body());
   assertTrue(ok.body().contains(caseOf.get(withEvidence).toString()),ok.body());
   assertTrue(ok.body().contains(withEvidence.toString()),"each row carries its patient for the command routes");
   assertFalse(ok.body().contains(noEvidence.toString()),"no evidence: left out");
   assertFalse(ok.body().contains(outOfScope.toString()),"outside the care scope: left out");
   assertTrue(ok.body().endsWith("\"truncated\":false}"),ok.body());
   assertEquals(404,queue(p,OTHER,"?view=FACILITY_QUEUE").statusCode(),"no triage:queue right");
   assertEquals(401,queue(p,"MEDICURIA_UNKNOWN_TOKEN_0123456789","?view=FACILITY_QUEUE").statusCode());
   assertEquals(400,queue(p,TOKEN,"?view=CASE_HISTORY").statusCode(),"not a listing view");
   assertEquals(400,queue(p,TOKEN,"?view=STATION_QUEUE").statusCode(),"station view needs its station");
  }finally{server.stop(0);}
 }
}
