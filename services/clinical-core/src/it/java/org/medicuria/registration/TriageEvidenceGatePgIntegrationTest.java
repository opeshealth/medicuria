package org.medicuria.registration;

import org.medicuria.triage.*;

import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.postgresql.ds.PGSimpleDataSource;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedClinicalAccessEvidence;
import static org.junit.jupiter.api.Assertions.*;

/** M03 existing-case evidence gate over M01 PatientExistence, on REAL PostgreSQL 18.6 as the restricted runtime role. Synthetic patients only. */
final class TriageEvidenceGatePgIntegrationTest {
 private static final String REFUSED="triage resource unavailable";
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static PGSimpleDataSource runtimeSource(){var d=new PGSimpleDataSource();d.setUrl(env("MEDICURIA_CC_TEST_JDBC_URL"));d.setUser(env("MEDICURIA_CC_TEST_DB_USER"));d.setPassword(env("MEDICURIA_CC_TEST_DB_PASSWORD"));return d;}
 private static final SecretKey KEY=new SecretKeySpec(new byte[32],"AES");
 private static final TriageJdbcPersistence.KeyResolver KEYS=new TriageJdbcPersistence.KeyResolver(){
  public SecretKey activeKey(){return KEY;} public SecretKey resolve(String id){return KEY;} public String activeId(){return "kms-dev-test-01";}};
 private static final Set<String> REG=Set.of("patient:register","patient:read","patient:identity-review","patient:merge-request","patient:merge-decide");
 private static final Set<String> TRI=Set.of("triage:intake","triage:read","triage:queue","triage:assess","triage:sign","triage:prioritize");
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final Instant now=Instant.now();

 private TriageJdbcPersistence port(){return new TriageJdbcPersistence(runtimeSource(),KEYS);}
 private TriageCommandCoordinator gated(){return new TriageCommandCoordinator(port(),new TriagePatientGate(a->new PatientExistence(scoped(a)))::requireActive);}
 private TriageCommandCoordinator ungated(){return new TriageCommandCoordinator(port(),(a,p)->{});}

 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private RegistrationJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private void facilities()throws SQLException{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"E1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"E2-"+fac2);
  }
 }
 private TrustedAccessContext registrar(){return new TrustedAccessContext(tenant,fac,UUID.randomUUID(),REG,Set.of());}
 private UUID register(String name)throws Exception{
  var a=registrar();
  var draft=new RegistrationDraft(name,LocalDate.of(1990,5,17),null,RegistrationDraft.BirthInformation.KNOWN,"en",true,RegistrationDraft.AdministrativeSex.FEMALE);
  var cmd=new RegistrationCommand(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),new byte[32],draft,now);
  assertEquals(RegistrationJdbc.State.COMMITTED,new RegistrationJdbc(scoped(a)).create(a,cmd,true,true,true,false,now).state());
  return cmd.patientId();
 }
 private void merge(UUID source,UUID target){
  var maker=registrar();var checker=registrar();UUID req=UUID.randomUUID();
  new PatientIdentityJdbc(scoped(maker)).requestMerge(maker,UUID.randomUUID(),req,source,target,"evidence-ref-0001",now);
  new PatientIdentityJdbc(scoped(checker)).decideMerge(checker,UUID.randomUUID(),req,true,"CONFIRMED_SAME",now);
 }
 private TrustedAccessContext staff(UUID facility,Set<String> caps,UUID...patients){return new TrustedAccessContext(tenant,facility,UUID.randomUUID(),caps,Set.of(patients));}
 private static TrustedClinicalAccessEvidence proof(TrustedAccessContext w,UUID patient){Instant n=Instant.now();return new TrustedClinicalAccessEvidence(w.tenantId(),w.facilityId(),w.actorId(),patient,n.minusSeconds(600),n.plusSeconds(600),true,true,true,true,true,true,true,w.capabilities());}
 private UUID arrive(TrustedAccessContext w,UUID patient){
  UUID id=UUID.randomUUID();Instant n=Instant.now();
  assertEquals(1,ungated().arrive(w,proof(w,patient),new TriagePersistencePort.Scope(tenant,w.facilityId(),patient,id),new TriageCommand(UUID.randomUUID(),w.actorId(),n,0,"r"),null).revision());
  return id;
 }
 private TriageCommandCoordinator.Result run(TriageCommandCoordinator co,TrustedAccessContext w,UUID patient,UUID id,UUID command,int rev,TriageAuthenticatedCommandGateway.Input in){
  return new TriageAuthenticatedCommandGateway(co,a->Optional.of(new org.medicuria.triage.TriageAcuityPolicy(UUID.randomUUID(),1,List.of(new org.medicuria.triage.TriageAcuityPolicy.Label("SYN-A",1,"Synthetic A","Synthetique A",null)))),org.medicuria.triage.TriagePaymentClearance.UNCONFIGURED).execute(w,proof(w,patient),new TriagePersistencePort.Scope(w.tenantId(),w.facilityId(),patient,id),new TriageCommand(command,w.actorId(),Instant.now(),rev,"r"),in);
 }
 private static TriageAuthenticatedCommandGateway.Input reason(){return TriageAuthenticatedCommandGateway.Input.text("ARRIVAL_REASON","synthetic reason");}
 private static TriageAuthenticatedCommandGateway.Input enqueue(){return TriageAuthenticatedCommandGateway.Input.reference("QUEUE_ENQUEUE",UUID.randomUUID());}

 @Test void newEvidenceIsRefusedForAMergedPatientWhileReplayAndCustodyContinue()throws Exception{
  ready();facilities();
  var gated=gated();
  UUID src=register("Evidence Source"),tgt=register("Evidence Target");
  var nurse=staff(fac,TRI,src,tgt);UUID id=arrive(nurse,src);
  UUID before=UUID.randomUUID();var consent=TriageAuthenticatedCommandGateway.Input.text("CONSENT_EVIDENCE","synthetic-ref");
  assertFalse(run(gated,nurse,src,id,before,1,consent).replay());
  merge(src,tgt);
  var replay=run(gated,nurse,src,id,before,1,consent);
  assertTrue(replay.replay(),"a command committed before the merge keeps its receipt");assertEquals(2,replay.revision());
  var observation=new TriageCase.Observation(UUID.randomUUID(),"synthetic-code","1","synthetic-unit",Instant.now(),nurse.actorId(),null);
  for(var in:List.of(reason(),consent,TriageAuthenticatedCommandGateway.Input.observation("OBSERVATION_RECORD",observation),
    TriageAuthenticatedCommandGateway.Input.text("ASSESSMENT_NARRATIVE","synthetic"),TriageAuthenticatedCommandGateway.Input.text("CLINICIAN_PRIORITY_SET","SYN-A"),TriageAuthenticatedCommandGateway.Input.simple("ASSESSMENT_ATTEST"))){
   var e=assertThrows(SecurityException.class,()->run(gated,nurse,src,id,UUID.randomUUID(),2,in),in.action());
   assertEquals(REFUSED,e.getMessage());assertFalse(e.getMessage().contains(tgt.toString()));
  }
  // revision 2 still applies: none of the refused commands wrote anything, and a custody operation is not stranded by the merge
  assertEquals(3,run(gated,nurse,src,id,UUID.randomUUID(),2,enqueue()).revision());
 }

 @Test void unknownForeignAndWrongRoleCallersGetNoEvidenceWritten()throws Exception{
  ready();facilities();
  var gated=gated();
  UUID unknown=UUID.randomUUID(),live=register("Evidence Live");
  var nurse=staff(fac,TRI,unknown,live);
  UUID orphan=arrive(nurse,unknown);
  assertEquals(REFUSED,assertThrows(SecurityException.class,()->run(gated,nurse,unknown,orphan,UUID.randomUUID(),1,reason())).getMessage(),"a case whose patient is absent from M01");
  UUID id=arrive(nurse,live);
  var foreign=staff(fac2,TRI,live);
  assertEquals(REFUSED,assertThrows(SecurityException.class,()->run(gated,foreign,live,id,UUID.randomUUID(),1,reason())).getMessage(),"another facility learns nothing");
  var otherTenant=new TrustedAccessContext(UUID.randomUUID(),fac,UUID.randomUUID(),TRI,Set.of(live));
  assertEquals(REFUSED,assertThrows(SecurityException.class,()->run(gated,otherTenant,live,id,UUID.randomUUID(),1,reason())).getMessage(),"another tenant learns nothing");
  var wrongRole=staff(fac,Set.of("triage:read"),live);
  assertThrows(SecurityException.class,()->run(gated,wrongRole,live,id,UUID.randomUUID(),1,reason()));
  assertEquals(2,run(gated,nurse,live,id,UUID.randomUUID(),1,reason()).revision(),"an active patient records evidence, at the untouched revision");
 }

 @Test void anUnavailableRegistryFailsClosedButDoesNotLookLikeARefusal()throws Exception{
  ready();facilities();
  var gated=gated();
  UUID live=register("Evidence Outage");var nurse=staff(fac,TRI,live);UUID id=arrive(nurse,live);
  UUID before=UUID.randomUUID();run(gated,nurse,live,id,before,1,reason());
  var down=new TriageCommandCoordinator(port(),(a,p)->{throw new IllegalStateException("patient registry unavailable");});
  assertThrows(IllegalStateException.class,()->run(down,nurse,live,id,UUID.randomUUID(),2,TriageAuthenticatedCommandGateway.Input.text("LANGUAGE","fr")));
  assertTrue(run(down,nurse,live,id,before,1,reason()).replay(),"a stored receipt needs no registry");
  assertEquals(3,run(gated,nurse,live,id,UUID.randomUUID(),2,TriageAuthenticatedCommandGateway.Input.text("LANGUAGE","fr")).revision());
 }

 @Test void concurrentEvidenceAdmitsExactlyOneForActiveAndNoneForMerged()throws Exception{
  ready();facilities();
  UUID live=register("Evidence Race"),src=register("Evidence Race Source"),tgt=register("Evidence Race Target");
  var nurse=staff(fac,TRI,live,src,tgt);UUID active=arrive(nurse,live),absorbed=arrive(nurse,src);merge(src,tgt);
  assertEquals(List.of(1,5,0),race(nurse,live,active));
  assertEquals(List.of(0,0,6),race(nurse,src,absorbed));
 }
 /** Six commands at one revision; returns [admitted, stale or conflicting, refused]. */
 private List<Integer> race(TrustedAccessContext nurse,UUID patient,UUID id)throws Exception{
  var gated=gated();
  var start=new CountDownLatch(1);var pool=Executors.newFixedThreadPool(6);var results=new ArrayList<Future<String>>();
  for(int i=0;i<6;i++)results.add(pool.submit(()->{start.await();
   try{run(gated,nurse,patient,id,UUID.randomUUID(),1,reason());return "ok";}
   catch(TriageCommandConflict e){return "conflict";}catch(SecurityException e){return REFUSED.equals(e.getMessage())?"refused":"other";}}));
  start.countDown();int ok=0,conflict=0,refused=0;
  for(var f:results){switch(f.get(60,TimeUnit.SECONDS)){case "ok"->ok++;case "conflict"->conflict++;case "refused"->refused++;default->fail("unexpected outcome");}}
  pool.shutdown();return List.of(ok,conflict,refused);
 }
}
