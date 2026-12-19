package org.medicuria.registration;

import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/**
 * M01 registration against a REAL disposable PostgreSQL 18.6 as the restricted runtime role (FORCE RLS, R001 runtime-authority overlay).
 * Exercises the EXISTING RegistrationJdbc / ScopedDbTransaction / DDL - nothing is reimplemented here. Synthetic data only.
 * The older V120RegistrationTest uses JDBC proxies and, by its own header, does not exercise PostgreSQL grants or RLS.
 */
final class RegistrationPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}

 private final UUID cell=UUID.randomUUID(),tenantA=UUID.randomUUID(),tenantB=UUID.randomUUID(),facA1=UUID.randomUUID(),facA2=UUID.randomUUID(),facB1=UUID.randomUUID();
 private final Instant now=Instant.now();

 private void exec(Connection c,String sql,Object...args)throws SQLException{
  try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<args.length;i++)s.setObject(i+1,args[i]);s.executeUpdate();}
 }
 private long count(String sql,Object...args)throws SQLException{
  try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<args.length;i++)s.setObject(i+1,args[i]);
   try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}
 }
 private void fixtures()throws SQLException{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   for(UUID t:List.of(tenantA,tenantB))exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",t,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenantA,cell,facA1,"A1-"+facA1);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenantA,cell,facA2,"A2-"+facA2);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenantB,cell,facB1,"B1-"+facB1);
  }
 }
 private TrustedAccessContext actor(UUID tenant,UUID facility){
  return new TrustedAccessContext(tenant,facility,UUID.randomUUID(),Set.of("patient:register","patient:identity-review"),Set.of());
 }
 /** Opens a runtime connection with an explicit transaction bound to `scope` (the server-side scope step), as production must. */
 private RegistrationJdbc.Connections scoped(TrustedAccessContext scope){
  return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,scope);return c;};
 }
 private RegistrationCommand command(RegistrationDraft draft){
  return new RegistrationCommand(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),new byte[32],draft,now);
 }
 private static RegistrationDraft unknownDraft(){return new RegistrationDraft(null,null,null,RegistrationDraft.BirthInformation.UNKNOWN,"fr",true,RegistrationDraft.AdministrativeSex.MALE);}
 private static RegistrationDraft knownDraft(){return new RegistrationDraft("Test Patient",LocalDate.of(1990,5,17),null,RegistrationDraft.BirthInformation.KNOWN,"en",true,RegistrationDraft.AdministrativeSex.FEMALE);}
 private RegistrationJdbc.Result register(TrustedAccessContext actor,RegistrationCommand cmd){
  return new RegistrationJdbc(scoped(actor)).create(actor,cmd,true,true,true,false,now);
 }

 @Test void theRuntimeRoleIsRestrictedAndOwnsNothing()throws Exception{
  ready();
  try(Connection c=runtime();Statement s=c.createStatement();ResultSet r=s.executeQuery(
   "SELECT rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication, rolinherit, current_setting('row_security') FROM pg_roles WHERE rolname=current_user")){
   r.next();assertFalse(r.getBoolean(1),"no superuser/BYPASSRLS/CREATEROLE/CREATEDB/REPLICATION");assertFalse(r.getBoolean(2),"NOINHERIT");assertEquals("on",r.getString(3));
  }
  assertEquals(0L,count("SELECT count(*) FROM pg_class c JOIN pg_roles r ON r.oid=c.relowner WHERE r.rolname=?",env("MEDICURIA_CC_TEST_DB_USER")),"runtime role owns no objects");
 }

 @Test void provisionalRegistrationCommitsPatientDemographicsAuditOutboxAndClaimAtomically()throws Exception{
  ready();fixtures();var a=actor(tenantA,facA1);var cmd=command(knownDraft());
  var result=register(a,cmd);
  assertEquals(RegistrationJdbc.State.COMMITTED,result.state());
  assertEquals(cmd.patientId(),result.patientId());
  for(String table:List.of("patient_master_index","patient_registration_demographics","patient_registration_audit","patient_registration_command_claim"))
   assertEquals(1L,count("SELECT count(*) FROM "+table+" WHERE tenant_id=? AND patient_id=?",tenantA,cmd.patientId()),table);
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND aggregate_id=? AND event_type='patient.registered.provisional' AND delivered_at IS NULL",tenantA,cmd.patientId()));
  try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT identity_status,revision,home_facility_id FROM patient_master_index WHERE patient_id=?")){
   s.setObject(1,cmd.patientId());try(ResultSet r=s.executeQuery()){r.next();assertEquals("PROVISIONAL",r.getString(1));assertEquals(1L,r.getLong(2));assertEquals(facA1,r.getObject(3,UUID.class));}
  }
  assertEquals(a.actorId(),UUID.fromString(stringOf("SELECT actor_id::text FROM patient_registration_audit WHERE patient_id=?",cmd.patientId())),"audit names the verified actor");
 }
 private String stringOf(String sql,Object...args)throws SQLException{
  try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<args.length;i++)s.setObject(i+1,args[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getString(1);}}
 }

 @Test void unknownDemographicsAreStoredAsUnknownAndNeverInvented()throws Exception{
  ready();fixtures();var a=actor(tenantA,facA1);var cmd=command(unknownDraft());
  assertEquals(RegistrationJdbc.State.COMMITTED,register(a,cmd).state());
  try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT legal_name,date_of_birth,estimated_age_years,birth_information_status,preferred_language FROM patient_registration_demographics WHERE patient_id=?")){
   s.setObject(1,cmd.patientId());try(ResultSet r=s.executeQuery()){r.next();assertNull(r.getString(1));assertNull(r.getDate(2));assertEquals(0,r.getInt(3));assertTrue(r.wasNull());assertEquals("UNKNOWN",r.getString(4));assertEquals("fr",r.getString(5));}
  }
 }

 @Test void aReplayedCommandIdRollsBackTheWholeSecondAttempt()throws Exception{
  ready();fixtures();var a=actor(tenantA,facA1);var first=command(knownDraft());
  assertEquals(RegistrationJdbc.State.COMMITTED,register(a,first).state());
  var second=new RegistrationCommand(UUID.randomUUID(),first.commandId(),UUID.randomUUID(),new byte[32],knownDraft(),now);
  // A retry with the same command id and details is a replay (lost reply): it answers with the first patient and writes nothing (f104c53c8).
  var replay=register(a,second);
  assertEquals(RegistrationJdbc.State.REPLAYED,replay.state(),"same command id must not register a second patient");
  assertEquals(first.patientId(),replay.patientId(),"the replay returns the patient the command first created");
  assertEquals(0L,count("SELECT count(*) FROM patient_master_index WHERE patient_id=?",second.patientId()),"patient insert rolled back with the failed claim");
  assertEquals(0L,count("SELECT count(*) FROM patient_registration_audit WHERE patient_id=?",second.patientId()));
  assertEquals(0L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=?",second.patientId()));
 }

 @Test void concurrentRegistrationsWithTheSameCommandIdCommitExactlyOnce()throws Exception{
  ready();fixtures();var a=actor(tenantA,facA1);UUID command=UUID.randomUUID();
  var pool=java.util.concurrent.Executors.newFixedThreadPool(8);var start=new java.util.concurrent.CountDownLatch(1);
  List<java.util.concurrent.Future<RegistrationJdbc.State>> results=new ArrayList<>();List<UUID> patients=new ArrayList<>();
  for(int i=0;i<8;i++){
   var cmd=new RegistrationCommand(UUID.randomUUID(),command,UUID.randomUUID(),new byte[32],knownDraft(),now);patients.add(cmd.patientId());
   results.add(pool.submit(()->{start.await();return new RegistrationJdbc(scoped(a)).create(a,cmd,true,true,true,false,now).state();}));
  }
  start.countDown();int committed=0;for(var f:results)if(f.get(60,java.util.concurrent.TimeUnit.SECONDS)==RegistrationJdbc.State.COMMITTED)committed++;
  pool.shutdown();
  assertEquals(1,committed,"one winner for one command id");
  assertEquals(1L,count("SELECT count(*) FROM patient_registration_command_claim WHERE command_id=?",command));
  long persisted=0;for(UUID p:patients)persisted+=count("SELECT count(*) FROM patient_master_index WHERE patient_id=?",p);
  assertEquals(1L,persisted,"the seven losers left no patient, audit or outbox rows behind");
  assertEquals(1L,count("SELECT count(*) FROM patient_registration_audit WHERE tenant_id=?",tenantA));
 }

 @Test void registrationOutsideTheBoundScopeIsRefusedByRowLevelSecurity()throws Exception{
  ready();fixtures();
  var claimed=actor(tenantA,facA1);
  // the policy checks the DATABASE scope: a connection bound to a different facility / tenant / nothing cannot write for this actor
  for(var wrongScope:List.of(actor(tenantA,facA2),actor(tenantB,facB1))){
   var cmd=command(knownDraft());
   var r=new RegistrationJdbc(scoped(wrongScope)).create(claimed,cmd,true,true,true,false,now);
   assertEquals(RegistrationJdbc.State.UNAVAILABLE,r.state());
   assertEquals(0L,count("SELECT count(*) FROM patient_master_index WHERE patient_id=?",cmd.patientId()));
  }
  var unbound=command(knownDraft());
  var r=new RegistrationJdbc(()->{Connection c=runtime();c.setAutoCommit(false);return c;}).create(claimed,unbound,true,true,true,false,now);
  assertEquals(RegistrationJdbc.State.UNAVAILABLE,r.state(),"no scope bound => default deny");
  assertEquals(0L,count("SELECT count(*) FROM patient_master_index WHERE patient_id=?",unbound.patientId()));
 }

 @Test void patientsAreInvisibleToOtherTenantsAndOtherFacilities()throws Exception{
  ready();fixtures();var a=actor(tenantA,facA1);var cmd=command(knownDraft());
  assertEquals(RegistrationJdbc.State.COMMITTED,register(a,cmd).state());
  assertEquals(1,visiblePatients(a,cmd.patientId()));
  assertEquals(0,visiblePatients(actor(tenantA,facA2),cmd.patientId()),"same tenant, other facility: minimum-necessary, no cross-facility read without a consent path");
  assertEquals(0,visiblePatients(actor(tenantB,facB1),cmd.patientId()),"other tenant");
  try(Connection c=runtime();Statement s=c.createStatement();ResultSet r=s.executeQuery("SELECT count(*) FROM patient_master_index")){r.next();assertEquals(0L,r.getLong(1),"unscoped session sees nothing");}
 }
 private int visiblePatients(TrustedAccessContext scope,UUID patient)throws SQLException{
  try(Connection c=runtime()){
   c.setAutoCommit(false);ScopedDbTransaction.bind(c,scope);
   try(PreparedStatement s=c.prepareStatement("SELECT count(*) FROM patient_master_index WHERE patient_id=?")){s.setObject(1,patient);try(ResultSet r=s.executeQuery()){r.next();int n=r.getInt(1);c.rollback();return n;}}
  }
 }

 @Test void identityStatusCannotBeChangedAndAuditIsAppendOnlyForTheRuntimeRole()throws Exception{
  ready();fixtures();var a=actor(tenantA,facA1);var cmd=command(knownDraft());
  assertEquals(RegistrationJdbc.State.COMMITTED,register(a,cmd).state());
  for(String sql:List.of(/* identity-status updates moved to R003 + the V023 transition guard: see PatientIdentityPgIntegrationTest */ "DELETE FROM patient_master_index",
    "UPDATE patient_registration_audit SET operation=operation","DELETE FROM patient_registration_audit","DELETE FROM patient_registration_demographics",
    "UPDATE patient_registration_command_claim SET patient_id=patient_id","DELETE FROM patient_registration_command_claim","UPDATE clinical_outbox SET delivered_at=now()","DELETE FROM clinical_outbox","SELECT * FROM clinical_outbox",
    "SELECT * FROM patient_identifier_tokens","SELECT * FROM patient_consent_records")){
   try(Connection c=runtime()){
    c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);
    var e=assertThrows(SQLException.class,()->{try(Statement s=c.createStatement()){s.execute(sql);}},sql);
    assertEquals("42501",e.getSQLState(),"permission denied expected for: "+sql);
   }
  }
  assertEquals("PROVISIONAL",stringOf("SELECT identity_status FROM patient_master_index WHERE patient_id=?",cmd.patientId()));
 }

 @Test void theRowPolicyRefusesNonProvisionalMergedForgedActorAndForeignOutboxInserts()throws Exception{
  ready();fixtures();var a=actor(tenantA,facA1);
  Map<String,Object[]> attempts=new LinkedHashMap<>();
  UUID p1=UUID.randomUUID(),p2=UUID.randomUUID(),p3=UUID.randomUUID();
  attempts.put("INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'VERIFIED',1)",new Object[]{tenantA,p1,facA1});
  attempts.put("INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',7)",new Object[]{tenantA,p2,facA1});
  attempts.put("INSERT INTO patient_registration_audit(tenant_id,facility_id,event_id,actor_id,patient_id,correlation_id,recorded_at,operation) VALUES(?,?,?,?,?,?,now(),'patient:register:provisional')",
   new Object[]{tenantA,facA1,UUID.randomUUID(),UUID.randomUUID(),p3,UUID.randomUUID()});
  attempts.put("INSERT INTO clinical_outbox(tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES(?,?,?,'encounter',?,1,'patient.registered.provisional',1,?,'{}'::jsonb)",
   new Object[]{tenantA,facA1,UUID.randomUUID(),p3,UUID.randomUUID()});
  attempts.put("INSERT INTO clinical_outbox(tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES(?,?,?,'patient',?,1,'patient.unapproved.event',1,?,'{}'::jsonb)",
   new Object[]{tenantA,facA1,UUID.randomUUID(),p3,UUID.randomUUID()});
  for(var e:attempts.entrySet()){
   try(Connection c=runtime()){
    c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);
    var ex=assertThrows(SQLException.class,()->{try(PreparedStatement s=c.prepareStatement(e.getKey())){for(int i=0;i<e.getValue().length;i++)s.setObject(i+1,e.getValue()[i]);s.executeUpdate();}},e.getKey());
    assertEquals("42501",ex.getSQLState(),"row-level security violation expected for: "+e.getKey());
   }
  }
  assertEquals(0L,count("SELECT count(*) FROM patient_master_index WHERE patient_id IN(?,?)",p1,p2));
 }

 @Test void identityAndDemographicInvariantsHoldAtTheDatabaseEvenForTheOwner()throws Exception{
  ready();fixtures();
  try(Connection c=admin()){
   UUID p=UUID.randomUUID(),q=UUID.randomUUID(),r=UUID.randomUUID();
   exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenantA,p,facA1);
   exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenantA,q,facA1);
   String[] bad={
    "INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES('%s','%s','%s','MERGED',1)".formatted(tenantA,r,facA1),
    "INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,merged_into_patient_id,revision) VALUES('%s','%s','%s','MERGED','%s',1)".formatted(tenantA,r,facA1,r),
    "INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,merged_into_patient_id,revision) VALUES('%s','%s','%s','VERIFIED','%s',1)".formatted(tenantA,r,facA1,p),
    "INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES('%s','%s','%s','PROVISIONAL',0)".formatted(tenantA,r,facA1),
    "INSERT INTO patient_registration_demographics(tenant_id,patient_id,facility_id,date_of_birth,birth_information_status,recorded_at) VALUES('%s','%s','%s','2000-01-01','UNKNOWN',now())".formatted(tenantA,p,facA1),
    "INSERT INTO patient_registration_demographics(tenant_id,patient_id,facility_id,estimated_age_years,birth_information_status,recorded_at) VALUES('%s','%s','%s',131,'ESTIMATED_AGE',now())".formatted(tenantA,p,facA1),
    "INSERT INTO patient_registration_demographics(tenant_id,patient_id,facility_id,birth_information_status,recorded_at) VALUES('%s','%s','%s','KNOWN',now())".formatted(tenantA,p,facA1),
    "INSERT INTO patient_registration_demographics(tenant_id,patient_id,facility_id,legal_name,birth_information_status,preferred_language,recorded_at) VALUES('%s','%s','%s','   ','UNKNOWN','en',now())".formatted(tenantA,p,facA1),
    "INSERT INTO patient_registration_demographics(tenant_id,patient_id,facility_id,birth_information_status,preferred_language,recorded_at) VALUES('%s','%s','%s','UNKNOWN','de',now())".formatted(tenantA,p,facA2)
   };
   for(String sql:bad)assertThrows(SQLException.class,()->{try(Statement s=c.createStatement()){s.execute(sql);}},sql);
   // identifier lineage: one keyed token identifies exactly one patient per system (no silent identifier reuse)
   byte[] token=new byte[32];token[0]=7;
   exec(c,"INSERT INTO patient_identifier_tokens(tenant_id,patient_id,identifier_system,identifier_token) VALUES(?,?,'national-id',?)",tenantA,p,token);
   assertThrows(SQLException.class,()->exec(c,"INSERT INTO patient_identifier_tokens(tenant_id,patient_id,identifier_system,identifier_token) VALUES(?,?,'national-id',?)",tenantA,q,token));
   assertThrows(SQLException.class,()->exec(c,"INSERT INTO patient_identifier_tokens(tenant_id,patient_id,identifier_system,identifier_token) VALUES(?,?,'national-id',?)",tenantA,q,new byte[16]));
   exec(c,"INSERT INTO patient_identifier_tokens(tenant_id,patient_id,identifier_system,identifier_token) VALUES(?,?,'passport',?)",tenantA,q,token);
   // a provisional record can be merged only into an existing record of the same tenant
   assertThrows(SQLException.class,()->exec(c,"UPDATE patient_master_index SET identity_status='MERGED',merged_into_patient_id=? WHERE patient_id=?",UUID.randomUUID(),q));
   assertThrows(SQLException.class,()->exec(c,"UPDATE patient_master_index SET identity_status='MERGED',merged_into_patient_id=? WHERE patient_id=?",p,p));
  }
 }

 @Test void consentWindowsAreWellFormed()throws Exception{
  ready();fixtures();
  try(Connection c=admin()){
   UUID p=UUID.randomUUID();
   exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenantA,p,facA1);
   assertThrows(SQLException.class,()->exec(c,"INSERT INTO patient_consent_records(tenant_id,patient_id,consent_id,facility_id,purpose_code,operation_code,status,effective_at,expires_at,revision) VALUES(?,?,?,?,'care','read','ACTIVE',now(),now()-interval '1 day',1)",tenantA,p,UUID.randomUUID(),facA1));
   assertThrows(SQLException.class,()->exec(c,"INSERT INTO patient_consent_records(tenant_id,patient_id,consent_id,facility_id,purpose_code,operation_code,status,effective_at,expires_at,revision) VALUES(?,?,?,?,'care','read','REVOKED',now(),now()+interval '1 day',1)",tenantA,p,UUID.randomUUID(),facA1));
   exec(c,"INSERT INTO patient_consent_records(tenant_id,patient_id,consent_id,facility_id,purpose_code,operation_code,status,effective_at,expires_at,revision) VALUES(?,?,?,?,'care','read','ACTIVE',now(),now()+interval '1 day',1)",tenantA,p,UUID.randomUUID(),facA1);
  }
 }

 @Test void duplicateCandidateLookupIsReadOnlyAndScopedForTheRuntimeRole()throws Exception{
  ready();fixtures();var a=actor(tenantA,facA1);var cmd=command(knownDraft());
  assertEquals(RegistrationJdbc.State.COMMITTED,register(a,cmd).state());
  byte[] lookup=new byte[32];lookup[1]=9;
  try(Connection c=admin()){exec(c,"INSERT INTO patient_identity_lookup(tenant_id,facility_id,lookup_hmac,patient_id,candidate_revision) VALUES(?,?,?,?,1)",tenantA,facA1,lookup,cmd.patientId());}
  try(Connection c=runtime()){
   c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);
   try(Statement s=c.createStatement();ResultSet r=s.executeQuery("SELECT count(*) FROM patient_identity_lookup")){r.next();assertEquals(1L,r.getLong(1));}
   var e=assertThrows(SQLException.class,()->{try(Statement s=c.createStatement()){s.execute("DELETE FROM patient_identity_lookup");}});
   assertEquals("42501",e.getSQLState());
  }
  try(Connection c=runtime()){
   c.setAutoCommit(false);ScopedDbTransaction.bind(c,actor(tenantB,facB1));
   try(Statement s=c.createStatement();ResultSet r=s.executeQuery("SELECT count(*) FROM patient_identity_lookup")){r.next();assertEquals(0L,r.getLong(1));}
  }
 }

 /** Owner decision 2026-12-13: two sexes. Standard registration records male or female while the facility rule registration.sex_required is on (default, V505). */
 @Test void standardRegistrationWithoutSexIsRefusedWhileTheFacilityRuleIsOnAndAcceptedEmptyWhenItIsOff()throws Exception{
  ready();fixtures();var a=actor(tenantA,facA1);
  var noSex=command(new RegistrationDraft("No Sex Given",LocalDate.of(1990,5,17),null,RegistrationDraft.BirthInformation.KNOWN,"en",true));
  assertEquals(RegistrationJdbc.State.SEX_REQUIRED,register(a,noSex).state());
  assertEquals(0L,count("SELECT count(*) FROM patient_master_index WHERE patient_id=?",noSex.patientId()),"nothing is written");
  assertEquals(0L,count("SELECT count(*) FROM patient_registration_command_claim WHERE command_id=?",noSex.commandId()),"the command id stays free");
  // The facility's administrator switches the rule off: the sex may then be left not recorded (NULL), never 'unknown'.
  var admin=new TrustedAccessContext(tenantA,facA1,UUID.randomUUID(),Set.of(org.medicuria.workflowrules.WorkflowRules.CHANGE),Set.of());
  try(Connection c=scoped(admin).open()){
   org.medicuria.workflowrules.WorkflowRules.change(c,admin,UUID.randomUUID(),org.medicuria.workflowrules.WorkflowRule.REGISTRATION_SEX_REQUIRED.key(),0L,false,"HOSPITAL_POLICY",now);
   c.commit();
  }
  assertEquals(RegistrationJdbc.State.COMMITTED,register(a,noSex).state());
  assertEquals(1L,count("SELECT count(*) FROM patient_registration_demographics WHERE patient_id=? AND administrative_sex IS NULL",noSex.patientId()));
  // The rule is per facility: the other facility of the same tenant still requires it.
  var other=actor(tenantA,facA2);
  assertEquals(RegistrationJdbc.State.SEX_REQUIRED,register(other,command(new RegistrationDraft("Other Facility",LocalDate.of(1990,5,17),null,RegistrationDraft.BirthInformation.KNOWN,"en",true))).state());
 }

 @Test void theDatabaseStoresOnlyMaleOrFemaleOrNothing()throws Exception{
  ready();fixtures();var a=actor(tenantA,facA1);var cmd=command(knownDraft());
  assertEquals(RegistrationJdbc.State.COMMITTED,register(a,cmd).state());
  assertEquals(1L,count("SELECT count(*) FROM patient_registration_demographics WHERE patient_id=? AND administrative_sex='female'",cmd.patientId()));
  try(Connection c=admin()){
   for(String refused:List.of("other","unknown","intersex","U","X","F","Male"))
    assertThrows(SQLException.class,()->exec(c,"UPDATE patient_registration_demographics SET administrative_sex=? WHERE patient_id=?",refused,cmd.patientId()),refused);
   exec(c,"UPDATE patient_registration_demographics SET administrative_sex=NULL WHERE patient_id=?",cmd.patientId());
  }
  assertEquals(0L,count("SELECT count(*) FROM information_schema.columns WHERE table_name IN ('patient_registration_demographics','patient_demographic_history')"
   +" AND column_name='administrative_sex' AND (is_nullable<>'YES' OR column_default IS NOT NULL)"),"no NOT NULL and no 'unknown' default");
  // Old history rows stay as recorded (NOT VALID); every new history row must be male, female or nothing.
  assertEquals(1L,count("SELECT count(*) FROM pg_constraint WHERE conname='patient_demographic_history_administrative_sex_check' AND NOT convalidated"
   +" AND pg_get_constraintdef(oid) LIKE '%male%' AND pg_get_constraintdef(oid) NOT LIKE '%unknown%' AND pg_get_constraintdef(oid) NOT LIKE '%other%'"));
  assertEquals(1L,count("SELECT count(*) FROM pg_constraint WHERE conname='patient_registration_demographics_administrative_sex_check' AND convalidated"
   +" AND pg_get_constraintdef(oid) NOT LIKE '%unknown%' AND pg_get_constraintdef(oid) NOT LIKE '%other%'"));
 }
}
