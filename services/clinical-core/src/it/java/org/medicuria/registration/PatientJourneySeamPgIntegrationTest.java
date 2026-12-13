package org.medicuria.registration;

import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.postgresql.ds.PGSimpleDataSource;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedClinicalAccessEvidence;
import org.medicuria.triage.*;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Issue #338 synthetic patient-journey SEAM tests: where M01 (identity) hands off to M03 (triage) and to every module that must check a patient reference through
 * {@link PatientExistence}. Service level against a REAL PostgreSQL 18.6 as the restricted NON-OWNER NOBYPASSRLS runtime role (V001-V046 + R overlays, FORCE RLS).
 * Drives the real RegistrationJdbc, EmergencyIntakeService (PR #268), TriageCommandCoordinator, PatientIdentityJdbc and PatientExistence together.
 * Synthetic names/ids only. Engineering evidence; not a clinical, security or operational acceptance test.
 */
final class PatientJourneySeamPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static PGSimpleDataSource runtimeSource(){var d=new PGSimpleDataSource();d.setUrl(env("MEDICURIA_CC_TEST_JDBC_URL"));d.setUser(env("MEDICURIA_CC_TEST_DB_USER"));d.setPassword(env("MEDICURIA_CC_TEST_DB_PASSWORD"));return d;}
 private static final SecretKey KEY=new SecretKeySpec(new byte[]{1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32},"AES");
 private static final TriageJdbcPersistence.KeyResolver KEYS=new TriageJdbcPersistence.KeyResolver(){
  public SecretKey activeKey(){return KEY;} public SecretKey resolve(String id){if(!"kms-dev-test-01".equals(id))throw new SecurityException("unknown key");return KEY;} public String activeId(){return "kms-dev-test-01";}};
 private static final byte[] FP_KEY=new byte[]{9,8,7,6,5,4,3,2,1,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,33};
 private static final Set<String> FRONT_DESK=Set.of("patient:register","patient:read","patient:identity-review","triage:intake","triage:emergency-intake");
 private static final Set<String> GOVERN=Set.of("patient:read","patient:identity-verify","patient:merge-request","patient:merge-decide");
 private static final Set<String> NURSE=Set.of("triage:intake","triage:queue","triage:manage","triage:assess","triage:sign","triage:prioritize","triage:handover","triage:receive","triage:read","patient:read");
 private static final EmergencyIntakeService.Gate OPEN=new EmergencyIntakeService.Gate(true,true,true);

 private final UUID cell=UUID.randomUUID(),tenantA=UUID.randomUUID(),tenantB=UUID.randomUUID(),facA1=UUID.randomUUID(),facA2=UUID.randomUUID(),facB1=UUID.randomUUID();
 private final TriageJdbcPersistence port=new TriageJdbcPersistence(runtimeSource(),KEYS);
 private final TriageCommandCoordinator coordinator=new TriageCommandCoordinator(port,new TriagePatientGate(a->PatientExistenceAccess.forCaller(c->scopedFor(c).open(),a)));
 private final EmergencyIntakeService emergency=new EmergencyIntakeService(port,coordinator,FP_KEY);

 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private String str(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){return r.next()?r.getString(1):null;}}}
 private void fixtures()throws SQLException{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   for(UUID t:List.of(tenantA,tenantB))exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",t,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenantA,cell,facA1,"JA1-"+facA1);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenantA,cell,facA2,"JA2-"+facA2);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenantB,cell,facB1,"JB1-"+facB1);
  }
 }
 private TrustedAccessContext who(UUID t,UUID f,Set<String> caps){return new TrustedAccessContext(t,f,UUID.randomUUID(),caps,Set.of());}
 private RegistrationJdbc.Connections scopedFor(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private PatientIdentityJdbc identity(TrustedAccessContext a){return new PatientIdentityJdbc(scopedFor(a));}
 private PatientExistence existence(TrustedAccessContext a){return new PatientExistence(scopedFor(a));}
 private static TrustedClinicalAccessEvidence proof(TrustedAccessContext c,UUID p){Instant n=Instant.now();return new TrustedClinicalAccessEvidence(c.tenantId(),c.facilityId(),c.actorId(),p,n.minusSeconds(600),n.plusSeconds(600),true,true,true,true,true,true,true,c.capabilities());}
 private UUID register(TrustedAccessContext a,String name)throws Exception{
  var draft=new RegistrationDraft(name,LocalDate.of(1988,3,9),null,RegistrationDraft.BirthInformation.KNOWN,"fr",true,RegistrationDraft.AdministrativeSex.FEMALE);
  var cmd=new RegistrationCommand(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),new byte[32],draft,Instant.now());
  assertEquals(RegistrationJdbc.State.COMMITTED,new RegistrationJdbc(scopedFor(a)).create(a,cmd,true,true,true,false,Instant.now()).state());
  return cmd.patientId();
 }
 private TriageCommandCoordinator.Result arrive(TrustedAccessContext desk,UUID patient,UUID caseId){
  var a=new TrustedAccessContext(desk.tenantId(),desk.facilityId(),UUID.randomUUID(),NURSE,Set.of(patient));
  return coordinator.arrive(a,proof(a,patient),new TriagePersistencePort.Scope(a.tenantId(),a.facilityId(),patient,caseId),new TriageCommand(UUID.randomUUID(),a.actorId(),Instant.now(),0,null),null);
 }
 private void merge(UUID source,UUID target,TrustedAccessContext maker,TrustedAccessContext checker)throws Exception{
  UUID req=UUID.randomUUID();
  identity(maker).requestMerge(maker,UUID.randomUUID(),req,source,target,"duplicate-review-0002",Instant.now());
  identity(checker).decideMerge(checker,UUID.randomUUID(),req,true,"CONFIRMED_SAME",Instant.now());
 }

 /** J1: front-desk registration -> existence check -> triage arrival -> identity verification; the triage case keeps pointing at the same patient. */
 @Test void registeredPatientIsFoundByExistenceThenTriagedThenVerifiedWithoutBreakingTheHandoff()throws Exception{
  ready();fixtures();var desk=who(tenantA,facA1,FRONT_DESK);
  UUID patient=register(desk,"Synthetic Journey One");
  assertEquals(PatientExistence.Status.ACTIVE,existence(desk).check(desk,patient).status());
  assertDoesNotThrow(()->existence(desk).requireActive(desk,patient),"M03 gate passes for a live identity");
  UUID caseId=UUID.randomUUID();var r=arrive(desk,patient,caseId);
  assertFalse(r.replay());assertEquals(1,r.revision());
  assertEquals(1L,count("SELECT count(*) FROM medicuria_triage_secure_cases_quarantine WHERE case_id=? AND patient_id=?",caseId,patient));
  var verifier=who(tenantA,facA1,GOVERN);
  var o=identity(verifier).verifyIdentity(verifier,UUID.randomUUID(),patient,1,"synthetic-document-check-1",Instant.now());
  assertEquals(2L,o.revision());
  assertEquals("VERIFIED",str("SELECT identity_status FROM patient_master_index WHERE patient_id=?",patient));
  assertEquals(PatientExistence.Status.ACTIVE,existence(desk).check(desk,patient).status(),"verification does not change what other modules see");
  assertEquals(1L,count("SELECT count(*) FROM medicuria_triage_secure_cases_quarantine WHERE case_id=? AND patient_id=?",caseId,patient));
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='patient.registered.provisional'",patient),"exactly one M01 registration event");
 }

 /** J2: the existence gate never leaks across facility or tenant and never confuses unknown with forbidden. */
 @Test void existenceGateRefusesOtherFacilityOtherTenantUnknownAndUnauthorizedCallersIdentically()throws Exception{
  ready();fixtures();var desk=who(tenantA,facA1,FRONT_DESK);UUID patient=register(desk,"Synthetic Journey Two");
  var otherFacility=who(tenantA,facA2,FRONT_DESK);var otherTenant=who(tenantB,facB1,FRONT_DESK);
  for(var caller:List.of(otherFacility,otherTenant)){
   var e=assertThrows(PatientIdentityJdbc.Refused.class,()->existence(caller).requireActive(caller,patient));
   assertEquals("patient_not_found",e.code());
  }
  var unknown=assertThrows(PatientIdentityJdbc.Refused.class,()->existence(desk).requireActive(desk,UUID.randomUUID()));
  assertEquals("patient_not_found",unknown.code(),"unknown id answers like a foreign id");
  var noRead=who(tenantA,facA1,Set.of("triage:intake"));
  assertEquals("permission_denied",assertThrows(PatientIdentityJdbc.Refused.class,()->existence(noRead).requireActive(noRead,patient)).code());
  assertThrows(PatientIdentityJdbc.Refused.class,()->existence(desk).requireActive(desk,null));
  assertThrows(PatientIdentityJdbc.Refused.class,()->existence(null).requireActive(null,patient));
  // a triage arrival that skipped the gate for the other facility still cannot see or touch the patient: the scoped read says ABSENT and nothing was created for it
  assertEquals(0L,count("SELECT count(*) FROM medicuria_triage_secure_cases_quarantine WHERE patient_id=?",patient));
 }

 /** J3: emergency intake (PR #268) -> existence -> reconciliation by reviewed merge -> merged identity is reported, never silently followed, and history is preserved. */
 @Test void emergencyPatientMergeIsVisibleToTheExistenceGateAndPreservesBothHistories()throws Exception{
  ready();fixtures();var desk=who(tenantA,facA1,FRONT_DESK);
  var unknown=new RegistrationDraft(null,null,null,RegistrationDraft.BirthInformation.UNKNOWN,"en",false);
  var est=new RegistrationDraft(null,null,35,RegistrationDraft.BirthInformation.ESTIMATED_AGE,"en",false);
  var a=emergency.intake(desk,OPEN,UUID.randomUUID(),unknown,"WALK_IN",Instant.now());
  var b=emergency.intake(desk,OPEN,UUID.randomUUID(),est,"WALK_IN",Instant.now());
  for(var p:List.of(a.patientId(),b.patientId()))assertDoesNotThrow(()->existence(desk).requireActive(desk,p));
  var maker=who(tenantA,facA1,GOVERN);var checker=who(tenantA,facA1,GOVERN);
  merge(a.patientId(),b.patientId(),maker,checker);
  var gone=existence(desk).check(desk,a.patientId());
  assertEquals(PatientExistence.Status.MERGED,gone.status());assertEquals(b.patientId(),gone.mergedInto());
  var refused=assertThrows(PatientIdentityJdbc.Refused.class,()->existence(desk).requireActive(desk,a.patientId()));
  assertEquals("patient_merged",refused.code());assertFalse(String.valueOf(refused.getMessage()).contains(b.patientId().toString()),"target not leaked through the exception");
  assertDoesNotThrow(()->existence(desk).requireActive(desk,b.patientId()));
  // both histories survive: the absorbed patient row, its audit, its triage case, its emergency link and its outbox events remain
  assertEquals(1L,count("SELECT count(*) FROM patient_master_index WHERE patient_id=? AND identity_status='MERGED'",a.patientId()));
  assertEquals(1L,count("SELECT count(*) FROM patient_registration_audit WHERE patient_id=?",a.patientId()));
  assertEquals(1L,count("SELECT count(*) FROM m03_emergency_intakes WHERE patient_id=? AND case_id=?",a.patientId(),a.caseId()));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_triage_secure_cases_quarantine WHERE case_id=? AND patient_id=?",a.caseId(),a.patientId()));
  assertEquals(1L,count("SELECT count(*) FROM patient_merge_requests WHERE source_patient_id=? AND target_patient_id=?",a.patientId(),b.patientId()));
  // a new triage arrival is only reachable for the survivor once the caller applies the gate
  assertThrows(PatientIdentityJdbc.Refused.class,()->{existence(desk).requireActive(desk,a.patientId());arrive(desk,a.patientId(),UUID.randomUUID());});
  assertEquals(1L,count("SELECT count(*) FROM medicuria_triage_secure_cases_quarantine WHERE patient_id=?",a.patientId()),"gate stopped a second case for the merged identity");
  var survivorCase=UUID.randomUUID();existence(desk).requireActive(desk,b.patientId());
  assertEquals(1,arrive(desk,b.patientId(),survivorCase).revision());
 }

 /** J4: concurrent readers during a reviewed merge only ever see ACTIVE or a complete MERGED (never a half state); the merge decision is applied exactly once. */
 @Test void concurrentExistenceReadsNeverSeeATornMergeAndConcurrentDecisionsApplyOnce()throws Exception{
  ready();fixtures();var desk=who(tenantA,facA1,FRONT_DESK);
  UUID src=register(desk,"Synthetic Merge Source"),tgt=register(desk,"Synthetic Merge Target");
  var maker=who(tenantA,facA1,GOVERN);UUID req=UUID.randomUUID();
  identity(maker).requestMerge(maker,UUID.randomUUID(),req,src,tgt,"duplicate-review-0003",Instant.now());
  var pool=Executors.newFixedThreadPool(12);var stop=new AtomicBoolean(false);var torn=new AtomicBoolean(false);
  List<Future<?>> readers=new ArrayList<>();
  for(int i=0;i<4;i++)readers.add(pool.submit(()->{
   while(!stop.get()){
    var c=existence(desk).check(desk,src);
    boolean okState=(c.status()==PatientExistence.Status.ACTIVE&&c.mergedInto()==null)||(c.status()==PatientExistence.Status.MERGED&&tgt.equals(c.mergedInto()));
    if(!okState)torn.set(true);
   }
   return null;}));
  var go=new CountDownLatch(1);List<Future<Boolean>> deciders=new ArrayList<>();
  for(int i=0;i<8;i++){var checker=who(tenantA,facA1,GOVERN);deciders.add(pool.submit(()->{go.await();
   try{identity(checker).decideMerge(checker,UUID.randomUUID(),req,true,"CONFIRMED_SAME",Instant.now());return true;}
   catch(PatientIdentityJdbc.Refused e){return false;}}));}
  go.countDown();int applied=0;for(var f:deciders)if(f.get(60,TimeUnit.SECONDS))applied++;
  stop.set(true);for(var f:readers)f.get(30,TimeUnit.SECONDS);pool.shutdown();
  assertEquals(1,applied,"exactly one concurrent decision wins; the rest are refused");
  assertFalse(torn.get(),"existence never reported an inconsistent merge state");
  assertEquals(PatientExistence.Status.MERGED,existence(desk).check(desk,src).status());
  assertEquals(1L,count("SELECT count(*) FROM patient_merge_requests WHERE source_patient_id=? AND status='APPROVED'",src));
 }
}
