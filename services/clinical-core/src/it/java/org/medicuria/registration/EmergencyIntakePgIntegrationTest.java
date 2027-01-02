package org.medicuria.registration;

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
import org.medicuria.triage.*;
import static org.junit.jupiter.api.Assertions.*;

/**
 * M03-S02 emergency intake with a PROVISIONAL M01 identity on a REAL PostgreSQL 18.6 as the restricted NON-OWNER NOBYPASSRLS runtime role
 * (V001-V036, R001/R003/R035/R037). Drives the real EmergencyIntakeService -> ProvisionalPatientWriter + TriageCommandCoordinator -> JDBC, then reconciles through the
 * EXISTING PatientIdentityJdbc verify / maker-checker merge. Synthetic data only; no acuity or clinical value exists in this flow. Not a clinical acceptance test.
 */
final class EmergencyIntakePgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static PGSimpleDataSource runtimeSource(){var d=new PGSimpleDataSource();d.setUrl(env("MEDICURIA_CC_TEST_JDBC_URL"));d.setUser(env("MEDICURIA_CC_TEST_DB_USER"));d.setPassword(env("MEDICURIA_CC_TEST_DB_PASSWORD"));return d;}
 private static final SecretKey KEY=new SecretKeySpec(new byte[]{1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32},"AES");
 private static final TriageJdbcPersistence.KeyResolver KEYS=new TriageJdbcPersistence.KeyResolver(){
  public SecretKey activeKey(){return KEY;} public SecretKey resolve(String id){if(!"kms-dev-test-01".equals(id))throw new SecurityException("unknown key");return KEY;} public String activeId(){return "kms-dev-test-01";}};
 private static final byte[] FP_KEY=new byte[]{9,8,7,6,5,4,3,2,1,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,33};
 private static final Set<String> CAPS=Set.of("patient:register","patient:identity-review","triage:intake","triage:emergency-intake");
 private static final EmergencyIntakeService.Gate OPEN=new EmergencyIntakeService.Gate(true,true,true);

 private final UUID cell=UUID.randomUUID(),tenantA=UUID.randomUUID(),tenantB=UUID.randomUUID(),facA1=UUID.randomUUID(),facA2=UUID.randomUUID();
 private final TriageJdbcPersistence port=new TriageJdbcPersistence(runtimeSource(),KEYS);
 private final EmergencyIntakeService service=new EmergencyIntakeService(port,new TriageCommandCoordinator(port,TestPatientGates.ALLOW_ALL),FP_KEY);

 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private String str(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){return r.next()?r.getString(1):null;}}}
 private void fixtures()throws SQLException{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   for(UUID t:List.of(tenantA,tenantB))exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",t,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenantA,cell,facA1,"EA1-"+facA1);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenantA,cell,facA2,"EA2-"+facA2);
  }
 }
 private TrustedAccessContext who(UUID t,UUID f,Set<String> caps){return new TrustedAccessContext(t,f,UUID.randomUUID(),caps,Set.of());}
 private static RegistrationDraft unknown(){return new RegistrationDraft(null,null,null,RegistrationDraft.BirthInformation.UNKNOWN,"fr",false);}
 private static RegistrationDraft estimated(){return new RegistrationDraft(null,null,40,RegistrationDraft.BirthInformation.ESTIMATED_AGE,"en",false);}
 private PatientIdentityJdbc identity(TrustedAccessContext a){return new PatientIdentityJdbc(()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;});}
 private long rows(String table,UUID patient)throws SQLException{return count("SELECT count(*) FROM "+table+" WHERE patient_id=?",patient);}
 private static long scalar(Connection c,String sql)throws SQLException{try(Statement s=c.createStatement();ResultSet r=s.executeQuery(sql)){r.next();return r.getLong(1);}}

 @Test void emergencyIntakeCreatesProvisionalPatientAndTriageCaseAtomicallyWithAuditAndOutbox()throws Exception{
  ready();fixtures();var me=who(tenantA,facA1,CAPS);UUID cmd=UUID.randomUUID();Instant now=Instant.now();
  var r=service.intake(me,OPEN,cmd,unknown(),"WALK_IN",now);
  assertFalse(r.replay());assertEquals(1,r.revision());
  assertEquals("PROVISIONAL",str("SELECT identity_status FROM patient_master_index WHERE patient_id=?",r.patientId()));
  assertEquals("1",str("SELECT revision::text FROM patient_master_index WHERE patient_id=?",r.patientId()));
  assertEquals("UNKNOWN",str("SELECT birth_information_status FROM patient_registration_demographics WHERE patient_id=?",r.patientId()),"no invented identity");
  assertNull(str("SELECT legal_name FROM patient_registration_demographics WHERE patient_id=?",r.patientId()));
  // Emergency intake may leave the sex not recorded (NULL); standard registration never may: never 'unknown'.
  assertNull(str("SELECT administrative_sex FROM patient_registration_demographics WHERE patient_id=?",r.patientId()),"sex not recorded, nothing invented");
  assertEquals(1L,rows("patient_registration_audit",r.patientId()));
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='patient.registered.provisional' AND delivered_at IS NULL",r.patientId()));
  assertEquals(1L,rows("patient_registration_command_claim",r.patientId()));
  assertEquals(1L,count("SELECT count(*) FROM m03_emergency_intakes WHERE patient_id=? AND case_id=? AND command_id=? AND arrival_mode='WALK_IN' AND registered_by=?",r.patientId(),r.caseId(),cmd,me.actorId()));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_triage_secure_cases_quarantine WHERE case_id=? AND patient_id=? AND revision=1",r.caseId(),r.patientId()));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_triage_secure_events_quarantine WHERE case_id=? AND operation='ARRIVAL'",r.caseId()));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_triage_secure_outbox_quarantine WHERE case_id=? AND published_at IS NULL",r.caseId()));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_triage_secure_receipts_quarantine WHERE case_id=? AND command_id=?",r.caseId(),cmd));
  var scope=new TriagePersistencePort.Scope(tenantA,facA1,r.patientId(),r.caseId());
  var c=port.transaction(u->u.loadLocked(scope));
  assertEquals("EMERGENCY_PROVISIONAL",c.metadata().get("intakeKind"),"case is clearly flagged");
  assertEquals("PROVISIONAL",c.metadata().get("identityStatus"));
  assertNull(c.clinicianPriority(),"no acuity default");
  assertEquals(TriageCase.Stage.ARRIVED,c.stage());
 }

 /** The list reception works from holds only records with a reason: a person nobody could name must be on it, with the reason's event, and a named one is not called unidentified. */
 @Test void aPatientNobodyCouldNameIsOnTheListOfIdentitiesToComplete()throws Exception{
  ready();fixtures();var me=who(tenantA,facA1,CAPS);UUID cmd=UUID.randomUUID();Instant now=Instant.now();
  var nameless=service.intake(me,OPEN,cmd,unknown(),"AMBULANCE",now);service.intake(me,OPEN,cmd,unknown(),"AMBULANCE",now);
  var named=service.intake(me,OPEN,UUID.randomUUID(),new RegistrationDraft("Synthetic Name",null,null,RegistrationDraft.BirthInformation.UNKNOWN,"fr",false),"AMBULANCE",now);
  assertEquals(1L,count("SELECT count(*) FROM patient_provisional_reasons WHERE patient_id=? AND facility_id=? AND reason='UNIDENTIFIED' AND recorded_by=?",nameless.patientId(),facA1,me.actorId()));
  assertEquals(1L,count("SELECT count(*) FROM patient_identity_events WHERE patient_id=? AND command_id=? AND event_kind='PROVISIONAL_REASON_RECORDED'",nameless.patientId(),cmd));
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='patient.provisional.reason_recorded'",nameless.patientId()));
  assertEquals(0L,rows("patient_provisional_reasons",named.patientId()));
 }

 /** People who came before the intake wrote the reason itself: one press puts each on the list with its own event, and nobody else. */
 @Test void namelessEmergencyPatientsFromBeforeAreListedByTheRecordsOffice()throws Exception{
  ready();fixtures();var me=who(tenantA,facA1,CAPS);Instant now=Instant.now();
  var first=service.intake(me,OPEN,UUID.randomUUID(),unknown(),"AMBULANCE",now);var second=service.intake(me,OPEN,UUID.randomUUID(),estimated(),"WALK_IN",now);
  var named=service.intake(me,OPEN,UUID.randomUUID(),new RegistrationDraft("Synthetic Name",null,null,RegistrationDraft.BirthInformation.UNKNOWN,null,false),"AMBULANCE",now);
  var elsewhere=service.intake(who(tenantA,facA2,CAPS),OPEN,UUID.randomUUID(),unknown(),"AMBULANCE",now);
  // As the records of an earlier release are: no reason and no event of it.
  try(Connection c=admin()){c.setAutoCommit(false);exec(c,"SET LOCAL session_replication_role = replica");
   for(UUID p:List.of(first.patientId(),second.patientId(),elsewhere.patientId())){exec(c,"DELETE FROM patient_provisional_reasons WHERE patient_id=?",p);exec(c,"DELETE FROM patient_identity_events WHERE patient_id=?",p);}
   c.commit();}
  var office=who(tenantA,facA1,Set.of("patient:register","patient:read"));
  var proofs=new PatientIdentityProofService(()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,office);return c;},null,PatientIdentityProofService.NO_IDENTIFIERS);
  org.medicuria.registration.api.EmergencyArrivals arrivals=org.medicuria.triage.api.EmergencyArrivalReads::firstRegistered;
  assertThrows(PatientIdentityJdbc.Refused.class,()->proofs.listUnidentified(who(tenantA,facA1,Set.of("patient:read")),UUID.randomUUID(),arrivals,now),"only who registers patients");
  assertEquals(0,proofs.listUnidentified(office,UUID.randomUUID(),org.medicuria.registration.api.EmergencyArrivals.NONE,now).recorded(),"a nameless record that was no emergency is left alone");
  UUID press=UUID.randomUUID();
  assertEquals(new PatientIdentityProofService.Listed(2,false),proofs.listUnidentified(office,press,arrivals,now));
  assertEquals(new PatientIdentityProofService.Listed(0,false),proofs.listUnidentified(office,press,arrivals,now),"the same press again records nobody twice");
  for(UUID p:List.of(first.patientId(),second.patientId())){
   assertEquals(1L,count("SELECT count(*) FROM patient_provisional_reasons WHERE patient_id=? AND reason='UNIDENTIFIED' AND recorded_by=?",p,office.actorId()));
   assertEquals(1L,count("SELECT count(*) FROM patient_identity_events WHERE patient_id=? AND event_kind='PROVISIONAL_REASON_RECORDED' AND actor_id=?",p,office.actorId()));
  }
  assertEquals(0L,rows("patient_provisional_reasons",named.patientId()));assertEquals(0L,rows("patient_provisional_reasons",elsewhere.patientId()));
  assertEquals(2L,proofs.unreconciled(office).get("total"));
 }

 @Test void replayAndConflictingReuseWriteNothingMore()throws Exception{
  ready();fixtures();var me=who(tenantA,facA1,CAPS);UUID cmd=UUID.randomUUID();
  var a=service.intake(me,OPEN,cmd,estimated(),"REFERRAL",Instant.now());
  var b=service.intake(me,OPEN,cmd,estimated(),"REFERRAL",Instant.now());
  assertTrue(b.replay());assertEquals(a.patientId(),b.patientId());assertEquals(a.caseId(),b.caseId());assertEquals(a.eventDigest(),b.eventDigest());
  assertEquals(1L,rows("patient_master_index",a.patientId()));assertEquals(1L,rows("medicuria_triage_secure_events_quarantine",a.patientId()));
  assertThrows(SecurityException.class,()->service.intake(me,OPEN,cmd,estimated(),"TRANSFER",Instant.now()),"same key, other arrival mode");
  assertThrows(SecurityException.class,()->service.intake(me,OPEN,cmd,unknown(),"REFERRAL",Instant.now()),"same key, other demographics");
  assertEquals(1L,count("SELECT count(*) FROM m03_emergency_intakes WHERE command_id=?",cmd));
 }

 @Test void concurrentRetriesOfOneCommandCreateExactlyOnePatientAndCase()throws Exception{
  ready();fixtures();var me=who(tenantA,facA1,CAPS);UUID cmd=UUID.randomUUID();
  var pool=Executors.newFixedThreadPool(8);var go=new CountDownLatch(1);List<Future<EmergencyIntakeService.Result>> fs=new ArrayList<>();
  for(int i=0;i<8;i++)fs.add(pool.submit(()->{go.await();return service.intake(me,OPEN,cmd,unknown(),"WALK_IN",Instant.now());}));
  go.countDown();int fresh=0;Set<UUID> patients=new HashSet<>();
  for(var f:fs){var r=f.get(60,TimeUnit.SECONDS);if(!r.replay())fresh++;patients.add(r.patientId());}
  pool.shutdown();
  assertEquals(1,fresh);assertEquals(1,patients.size());
  UUID p=patients.iterator().next();
  assertEquals(1L,rows("patient_master_index",p));assertEquals(1L,rows("medicuria_triage_secure_cases_quarantine",p));
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='patient.registered.provisional'",p));assertEquals(1L,rows("patient_provisional_reasons",p));assertEquals(1L,rows("medicuria_triage_secure_outbox_quarantine",p));
  var other=service.intake(me,OPEN,UUID.randomUUID(),unknown(),"WALK_IN",Instant.now());assertNotEquals(p,other.patientId());
 }

 @Test void aFailureAfterPatientCreationRollsEverythingBack()throws Exception{
  ready();fixtures();var me=who(tenantA,facA1,CAPS);UUID cmd=UUID.randomUUID();
  TriagePersistencePort failing=new TriagePersistencePort(){
   public <T> T transaction(java.util.function.Function<Unit,T> w){return port.transaction(w);}
   public <T> T transactionWithConnection(java.util.function.BiFunction<Connection,Unit,T> w){
    return port.transactionWithConnection((c,u)->w.apply(c,new Unit(){
     public TriageCase loadLocked(Scope s){return u.loadLocked(s);} public Receipt receipt(Scope s,UUID id){return u.receipt(s,id);}
     public void create(TriageCase x){throw new IllegalStateException("injected triage failure");}
     public void update(TriageCase a,TriageCase b){u.update(a,b);} public void appendAuditAndOutbox(TriageCase x,TriageCase.Change ch){u.appendAuditAndOutbox(x,ch);}
     public void saveReceipt(Scope s,Receipt r){u.saveReceipt(s,r);}}));}
  };
  var broken=new EmergencyIntakeService(failing,new TriageCommandCoordinator(failing,TestPatientGates.ALLOW_ALL),FP_KEY);
  long patientsBefore=count("SELECT count(*) FROM patient_master_index WHERE tenant_id=?",tenantA);
  long outboxBefore=count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=?",tenantA);
  assertThrows(IllegalStateException.class,()->broken.intake(me,OPEN,cmd,unknown(),"WALK_IN",Instant.now()));
  assertEquals(patientsBefore,count("SELECT count(*) FROM patient_master_index WHERE tenant_id=?",tenantA),"no orphan patient");
  assertEquals(outboxBefore,count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=?",tenantA),"no orphan outbox event");
  assertEquals(0L,count("SELECT count(*) FROM m03_emergency_intakes WHERE command_id=?",cmd));
  assertEquals(0L,count("SELECT count(*) FROM patient_registration_command_claim WHERE command_id=?",cmd));
  assertFalse(service.intake(me,OPEN,cmd,unknown(),"WALK_IN",Instant.now()).replay(),"nothing was claimed, same id succeeds");
 }

 @Test void refusalsWriteNothing()throws Exception{
  ready();fixtures();long before=count("SELECT count(*) FROM patient_master_index WHERE tenant_id=?",tenantA);
  var noEmergency=who(tenantA,facA1,Set.of("patient:register","patient:identity-review","triage:intake"));
  var noIntake=who(tenantA,facA1,Set.of("patient:register","patient:identity-review","triage:emergency-intake"));
  var noRegister=who(tenantA,facA1,Set.of("triage:intake","triage:emergency-intake"));
  var noReview=who(tenantA,facA1,Set.of("patient:register","triage:intake","triage:emergency-intake"));
  for(var bad:List.of(noEmergency,noIntake,noRegister,noReview))
   assertThrows(SecurityException.class,()->service.intake(bad,OPEN,UUID.randomUUID(),unknown(),"WALK_IN",Instant.now()));
  var me=who(tenantA,facA1,CAPS);
  assertThrows(SecurityException.class,()->service.intake(me,new EmergencyIntakeService.Gate(false,true,true),UUID.randomUUID(),unknown(),"WALK_IN",Instant.now()),"inactive facility");
  assertThrows(SecurityException.class,()->service.intake(me,new EmergencyIntakeService.Gate(true,false,true),UUID.randomUUID(),unknown(),"WALK_IN",Instant.now()),"no valid shift");
  assertThrows(SecurityException.class,()->service.intake(me,new EmergencyIntakeService.Gate(true,true,false),UUID.randomUUID(),unknown(),"WALK_IN",Instant.now()),"grants not current");
  assertThrows(IllegalArgumentException.class,()->service.intake(me,OPEN,UUID.randomUUID(),unknown(),"NOT_A_CHANNEL",Instant.now()),"unknown arrival mode");
  assertEquals(before,count("SELECT count(*) FROM patient_master_index WHERE tenant_id=?",tenantA));
  var ghost=who(tenantA,UUID.randomUUID(),CAPS);
  assertThrows(RuntimeException.class,()->service.intake(ghost,OPEN,UUID.randomUUID(),unknown(),"WALK_IN",Instant.now()),"facility unknown to the tenant");
  assertEquals(before,count("SELECT count(*) FROM patient_master_index WHERE tenant_id=?",tenantA));
 }

 @Test void linkRowIsScopedImmutableAndForgeryProof()throws Exception{
  ready();fixtures();var me=who(tenantA,facA1,CAPS);var r=service.intake(me,OPEN,UUID.randomUUID(),unknown(),"WALK_IN",Instant.now());
  try(Connection c=runtime()){
   c.setAutoCommit(false);
   assertEquals(0L,scalar(c,"SELECT count(*) FROM m03_emergency_intakes"),"no scope -> nothing visible");
   ScopedDbTransaction.bind(c,who(tenantA,facA2,CAPS));assertEquals(0L,scalar(c,"SELECT count(*) FROM m03_emergency_intakes"),"other facility");
   ScopedDbTransaction.bind(c,who(tenantB,facA1,CAPS));assertEquals(0L,scalar(c,"SELECT count(*) FROM m03_emergency_intakes"),"other tenant");
   ScopedDbTransaction.bind(c,me);assertEquals(1L,scalar(c,"SELECT count(*) FROM m03_emergency_intakes WHERE case_id='"+r.caseId()+"'"));
   c.rollback();
  }
  for(String sql:List.of("UPDATE m03_emergency_intakes SET arrival_mode='TRANSFER'","DELETE FROM m03_emergency_intakes")){
   try(Connection c=runtime()){c.setAutoCommit(false);ScopedDbTransaction.bind(c,me);
    try{exec(c,sql);fail("immutable link: "+sql);}catch(SQLException expected){c.rollback();}}
  }
  assertEquals("WALK_IN",str("SELECT arrival_mode FROM m03_emergency_intakes WHERE case_id=?",r.caseId()));
  try(Connection c=runtime()){c.setAutoCommit(false);ScopedDbTransaction.bind(c,me);
   try{exec(c,"INSERT INTO m03_emergency_intakes VALUES (?,?,?,?,?,'WALK_IN',?,?,now())",tenantA,facA1,UUID.randomUUID(),r.patientId(),UUID.randomUUID(),new byte[32],UUID.randomUUID());fail("forged actor");}
   catch(SQLException expected){c.rollback();}}
  try(Connection c=runtime()){c.setAutoCommit(false);ScopedDbTransaction.bind(c,who(tenantA,facA2,CAPS));
   try{exec(c,"INSERT INTO m03_emergency_intakes VALUES (?,?,?,?,?,'WALK_IN',?,?,now())",tenantA,facA1,UUID.randomUUID(),r.patientId(),UUID.randomUUID(),new byte[32],UUID.randomUUID());fail("cross-facility forgery");}
   catch(SQLException expected){c.rollback();}}
  var other=who(tenantA,facA2,CAPS);
  var fresh=service.intake(other,OPEN,UUID.randomUUID(),unknown(),"WALK_IN",Instant.now());assertNotEquals(r.patientId(),fresh.patientId());
 }

 @Test void provisionalEmergencyPatientIsReconciledThroughTheExistingVerifyAndMergeFlow()throws Exception{
  ready();fixtures();var reg=who(tenantA,facA1,CAPS);
  var a=service.intake(reg,OPEN,UUID.randomUUID(),unknown(),"WALK_IN",Instant.now());
  var b=service.intake(reg,OPEN,UUID.randomUUID(),estimated(),"WALK_IN",Instant.now());
  Set<String> govern=Set.of("patient:read","patient:identity-verify","patient:merge-request","patient:merge-decide");
  var requester=who(tenantA,facA1,govern);var decider=who(tenantA,facA1,govern);
  UUID req=UUID.randomUUID();
  identity(requester).requestMerge(requester,UUID.randomUUID(),req,a.patientId(),b.patientId(),"duplicate-review-0001",Instant.now());
  assertEquals("PROVISIONAL",str("SELECT identity_status FROM patient_master_index WHERE patient_id=?",a.patientId()),"a request merges nothing");
  assertThrows(PatientIdentityJdbc.Refused.class,()->identity(requester).decideMerge(requester,UUID.randomUUID(),req,true,"CONFIRMED_SAME",Instant.now()),"maker-checker");
  identity(decider).decideMerge(decider,UUID.randomUUID(),req,true,"CONFIRMED_SAME",Instant.now());
  assertEquals("MERGED",str("SELECT identity_status FROM patient_master_index WHERE patient_id=?",a.patientId()));
  assertEquals(b.patientId().toString(),str("SELECT merged_into_patient_id::text FROM patient_master_index WHERE patient_id=?",a.patientId()));
  var o=identity(decider).verifyIdentity(decider,UUID.randomUUID(),b.patientId(),1,"national-id-check-1",Instant.now());
  assertEquals(2L,o.revision());assertEquals("VERIFIED",str("SELECT identity_status FROM patient_master_index WHERE patient_id=?",b.patientId()));
  assertEquals(1L,count("SELECT count(*) FROM m03_emergency_intakes WHERE patient_id=?",a.patientId()));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_triage_secure_cases_quarantine WHERE case_id=?",a.caseId()));
 }
}
