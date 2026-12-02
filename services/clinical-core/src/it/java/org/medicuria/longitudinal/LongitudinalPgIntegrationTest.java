package org.medicuria.longitudinal;

import java.lang.reflect.Proxy;
import java.sql.*;
import java.time.*;
import java.util.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedClinicalAccessEvidence;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.longitudinal.ClinicalCaseCore.*;

/**
 * M04/M05/M06 longitudinal case store against a REAL disposable PostgreSQL 18.6 as the restricted runtime role (R002 overlay).
 * Drives the EXISTING LongitudinalJdbcProvisioning / LongitudinalJdbcPersistence / ClinicalCaseCore / EncounterActions /
 * NoteActions / ObservationActions; nothing is reimplemented. Synthetic data only. The older tests use an in-memory store or
 * a fake PostgreSQL and, by their headers, do not exercise grants or RLS.
 */
final class LongitudinalPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static DataSource runtimeSource(){
  return (DataSource)Proxy.newProxyInstance(DataSource.class.getClassLoader(),new Class<?>[]{DataSource.class},(p,m,a)->{
   if(m.getName().equals("getConnection"))return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));
   throw new UnsupportedOperationException(m.getName());});
 }
 private static final SecretKey KEY=new SecretKeySpec(new byte[32],"AES");
 private static final SecretKey OTHER=new SecretKeySpec(java.util.stream.IntStream.range(1,33).collect(()->new byte[32],(b,i)->b[i-1]=(byte)i,(x,y)->{}),"AES");
 private static LongitudinalEnvelopeCrypto.KeyResolver keys(SecretKey key){
  return new LongitudinalEnvelopeCrypto.KeyResolver(){
   public String activeId(){return "kms-test";}public SecretKey activeKey(){return key;}
   public SecretKey resolve(String id){if(!"kms-test".equals(id))throw new SecurityException("unknown key");return key;}};
 }

 private final UUID A=UUID.randomUUID(),B=UUID.randomUUID();
 private final Scope scope=new Scope(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID());
 private final Set<String> caps=Set.of("encounter.write","encounter.assign","encounter.admission.approve","encounter.transfer.accept","encounter.discharge.authorize",
  "note.write","note.sign","note.cosign","note.error.flag","observation.write","observation.verify","observation.invalidate","observation.read");
 private final Actor a=new Actor(A,caps),b=new Actor(B,caps);
 private int tick=0;
 private final Instant base=Instant.parse("2026-10-31T09:00:00Z");

 private void provision(Scope s){
  Instant now=Instant.now();
  var identity=new TrustedAccessContext(s.tenant(),s.facility(),A,Set.of("encounter.provision"),Set.of(s.patient()));
  var proof=new TrustedClinicalAccessEvidence(s.tenant(),s.facility(),A,s.patient(),now.minusSeconds(10),now.plusSeconds(60),true,true,true,true,true,true,true,Set.of("encounter.provision"));
  TestScopeSeed.seed(s);
  new LongitudinalJdbcProvisioning(runtimeSource(),keys(KEY)).initialize(identity,proof,s,now);
 }
 private ClinicalCaseCore core(SecretKey key){return new ClinicalCaseCore(new LongitudinalJdbcPersistence(runtimeSource(),keys(key)));}
 private long revision(Scope s)throws SQLException{return count("SELECT revision FROM medicuria_longitudinal_cases_quarantine WHERE encounter_id=?",s.encounter());}
 private Command cmd(long expected){return new Command(UUID.randomUUID(),expected,base.plusSeconds(++tick));}
 private Result enc(ClinicalCaseCore c,Actor who,String op,Map<String,String> arg)throws SQLException{return EncounterActions.run(c,scope,who,cmd(revision(scope)),op,arg);}
 private Result note(ClinicalCaseCore c,Actor who,String op,Map<String,String> arg)throws SQLException{return NoteActions.run(c,scope,who,cmd(revision(scope)),op,arg);}
 private Result obs(ClinicalCaseCore c,Actor who,String op,Map<String,String> arg)throws SQLException{return ObservationActions.run(c,scope,who,cmd(revision(scope)),op,arg);}
 private static long count(String sql,Object...args)throws SQLException{
  try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<args.length;i++)s.setObject(i+1,args[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}
 }
 private long rows(String table,Scope s)throws SQLException{return count("SELECT count(*) FROM "+table+" WHERE encounter_id=?",s.encounter());}

 /** checkin -> active -> clinician -> admission (second actor approves) -> bed proposal -> room -> transfer -> discharge plan -> authorised discharge. */
 private void lifecycle(ClinicalCaseCore c)throws Exception{
  enc(c,a,"encounter.checkin",Map.of());enc(c,a,"encounter.activate",Map.of());
  enc(c,a,"encounter.assign_clinician",Map.of("clinicianId",A.toString()));
  enc(c,a,"encounter.request_admission",Map.of("reason","Synthetic clinician-documented admission request"));
  enc(c,b,"encounter.approve_admission",Map.of());
  enc(c,a,"encounter.propose_bed",Map.of("bedId",UUID.randomUUID().toString()));
  enc(c,a,"encounter.record_room",Map.of("room","Room 2B"));
 }

 @Test void theEncounterNoteAndObservationEnginesPersistAtomicallyUnderTheRestrictedRole()throws Exception{
  ready();provision(scope);var c=core(KEY);
  assertEquals(0L,revision(scope));
  lifecycle(c);
  UUID note=UUID.randomUUID(),ob=UUID.randomUUID();
  note(c,a,"note.create_draft",Map.of("noteId",note.toString()));
  note(c,a,"note.write_draft",Map.of("noteId",note.toString(),"body","Synthetic clinician authored observation ZEBRA-PLAINTEXT-MARKER."));
  note(c,a,"note.request_review",Map.of("noteId",note.toString(),"reviewerId",B.toString()));
  note(c,b,"note.ready_to_sign",Map.of("noteId",note.toString()));
  note(c,a,"note.sign",Map.of("noteId",note.toString()));
  obs(c,a,"observation.capture_numeric",Map.of("observationId",ob.toString(),"code","local:pulse","value","82","unit","/min","measuredAt","2026-10-31T08:59:00Z"));
  obs(c,a,"observation.request_verification",Map.of("observationId",ob.toString()));
  obs(c,b,"observation.verify",Map.of("observationId",ob.toString()));
  enc(c,a,"encounter.submit_discharge_plan",Map.of("plan","Synthetic clinician-authored discharge plan"));
  enc(c,b,"encounter.authorize_discharge",Map.of("authority","Verified responsible clinician attestation"));
  assertEquals(Stage.DISCHARGED,load(c).stage);
  assertThrows(IllegalStateException.class,()->EncounterActions.run(c,scope,a,cmd(revision(scope)),"encounter.record_location",Map.of("location","Ward East")),"a closed encounter accepts no further encounter changes");
  assertThrows(IllegalStateException.class,()->note(c,a,"note.create_draft",Map.of("noteId",UUID.randomUUID().toString())),"no new clinical note may be started after encounter closure");
  long rev=revision(scope);
  assertEquals(17L,rev,"7 encounter + 5 note + 3 observation + 2 discharge commits; the refused note left no revision");
  for(String t:List.of("medicuria_longitudinal_events_quarantine","medicuria_longitudinal_receipts_quarantine","medicuria_longitudinal_outbox_quarantine"))
   assertEquals(rev,rows(t,scope),t+" has exactly one row per committed revision");
  assertEquals(0L,count("SELECT count(*) FROM medicuria_longitudinal_cases_quarantine WHERE encounter_id=? AND position(convert_to('ZEBRA-PLAINTEXT-MARKER','UTF8') in encrypted_snapshot)>0",scope.encounter()),"the snapshot is ciphertext; clinical text never appears in the row");
  assertEquals(0L,count("SELECT count(*) FROM medicuria_longitudinal_events_quarantine WHERE encounter_id=? AND action LIKE '%ZEBRA%'",scope.encounter()));
  // a fresh engine reloads the whole aggregate and verifies the ledger against the database
  State reloaded=load(core(KEY));
  assertEquals(rev,reloaded.revision);assertTrue(auditValid(reloaded));assertEquals(Stage.DISCHARGED,reloaded.stage);
  assertEquals(Note.Status.SIGNED,reloaded.notes.get(note).status);assertEquals(Observation.Status.VERIFIED,reloaded.observations.get(ob).status);
 }
 private State load(ClinicalCaseCore unused){
  State[] out=new State[1];
  new LongitudinalJdbcPersistence(runtimeSource(),keys(KEY)).transaction(scope,tx->{out[0]=tx.loadLocked();return null;});
  return out[0];
 }

 @Test void bedProposalIsNotOccupancyAndThereIsNoCrossPatientBedLock()throws Exception{
  ready();provision(scope);var c=core(KEY);
  enc(c,a,"encounter.checkin",Map.of());enc(c,a,"encounter.activate",Map.of());enc(c,a,"encounter.assign_clinician",Map.of("clinicianId",A.toString()));
  enc(c,a,"encounter.request_admission",Map.of("reason","Synthetic admission"));enc(c,b,"encounter.approve_admission",Map.of());
  UUID bed=UUID.randomUUID();enc(c,a,"encounter.propose_bed",Map.of("bedId",bed.toString()));
  State s=load(c);
  assertEquals(bed,s.bedReservation);assertNull(s.bed,"a proposal never becomes occupancy");
  // a second encounter can propose the SAME bed: no shared occupancy table exists to arbitrate (confirmed gap M04-12)
  Scope other=new Scope(scope.tenant(),scope.facility(),UUID.randomUUID(),UUID.randomUUID());
  provision(other);var c2=new ClinicalCaseCore(new LongitudinalJdbcPersistence(runtimeSource(),keys(KEY)));
  EncounterActions.run(c2,other,a,cmd(0),"encounter.checkin",Map.of());
  EncounterActions.run(c2,other,a,cmd(1),"encounter.activate",Map.of());
  EncounterActions.run(c2,other,a,cmd(2),"encounter.assign_clinician",Map.of("clinicianId",A.toString()));
  EncounterActions.run(c2,other,a,cmd(3),"encounter.request_admission",Map.of("reason","Synthetic admission"));
  EncounterActions.run(c2,other,b,cmd(4),"encounter.approve_admission",Map.of());
  EncounterActions.run(c2,other,a,cmd(5),"encounter.propose_bed",Map.of("bedId",bed.toString()));
  assertEquals(2L,count("SELECT count(DISTINCT encounter_id) FROM medicuria_longitudinal_outbox_quarantine WHERE event_type='encounter.propose_bed' AND encounter_id IN(?,?)",scope.encounter(),other.encounter()));
 }

 @Test void aReplayedCommandReturnsTheSameResultAndWritesNothing()throws Exception{
  ready();provision(scope);var c=core(KEY);
  Command first=cmd(0);
  Result r1=EncounterActions.run(c,scope,a,first,"encounter.checkin",Map.of());
  Result r2=EncounterActions.run(c,scope,a,first,"encounter.checkin",Map.of());
  assertFalse(r1.replay());assertTrue(r2.replay());assertEquals(r1.auditHash(),r2.auditHash());
  assertEquals(1L,revision(scope));assertEquals(1L,rows("medicuria_longitudinal_events_quarantine",scope));
  // the same command id with a different payload is refused as tampered evidence
  assertThrows(SecurityException.class,()->EncounterActions.run(c,scope,a,first,"encounter.activate",Map.of()));
 }

 @Test void aStaleRevisionIsRefusedAndLeavesNoPartialRows()throws Exception{
  ready();provision(scope);var c=core(KEY);
  EncounterActions.run(c,scope,a,cmd(0),"encounter.checkin",Map.of());
  assertThrows(IllegalStateException.class,()->EncounterActions.run(c,scope,a,cmd(0),"encounter.activate",Map.of()));
  assertEquals(1L,revision(scope));assertEquals(1L,rows("medicuria_longitudinal_outbox_quarantine",scope));
 }

 @Test void concurrentWritersOnOneCaseNeverForkTheAuditChain()throws Exception{
  ready();provision(scope);var c=core(KEY);
  EncounterActions.run(c,scope,a,cmd(0),"encounter.checkin",Map.of());
  var pool=java.util.concurrent.Executors.newFixedThreadPool(6);var go=new java.util.concurrent.CountDownLatch(1);List<java.util.concurrent.Future<Boolean>> out=new ArrayList<>();
  for(int i=0;i<6;i++){Command k=cmd(1);out.add(pool.submit(()->{go.await();try{EncounterActions.run(core(KEY),scope,a,k,"encounter.activate",Map.of());return true;}catch(RuntimeException e){return false;}}));}
  go.countDown();int ok=0;for(var f:out)if(f.get(60,java.util.concurrent.TimeUnit.SECONDS))ok++;pool.shutdown();
  assertEquals(1,ok,"exactly one writer advances revision 1");
  assertEquals(2L,revision(scope));assertTrue(auditValid(load(c)));
  assertEquals(2L,rows("medicuria_longitudinal_events_quarantine",scope));
 }

 @Test void otherPatientsEncountersFacilitiesAndTenantsAreInvisible()throws Exception{
  ready();provision(scope);var c=core(KEY);EncounterActions.run(c,scope,a,cmd(0),"encounter.checkin",Map.of());
  for(Scope other:List.of(new Scope(scope.tenant(),scope.facility(),UUID.randomUUID(),scope.encounter()),new Scope(scope.tenant(),scope.facility(),scope.patient(),UUID.randomUUID()),
    new Scope(scope.tenant(),UUID.randomUUID(),scope.patient(),scope.encounter()),new Scope(UUID.randomUUID(),scope.facility(),scope.patient(),scope.encounter()))){
   assertThrows(SecurityException.class,()->EncounterActions.run(c,other,a,cmd(1),"encounter.activate",Map.of()),"no row is reachable under a different scope");
  }
  try(Connection raw=DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));Statement st=raw.createStatement();
      ResultSet r=st.executeQuery("SELECT (SELECT count(*) FROM medicuria_longitudinal_cases_quarantine)+(SELECT count(*) FROM medicuria_longitudinal_events_quarantine)")){
   r.next();assertEquals(0L,r.getLong(1),"an unscoped session sees nothing");}
  assertThrows(Exception.class,()->{var id=new TrustedAccessContext(scope.tenant(),scope.facility(),A,Set.of("encounter.provision"),Set.of(UUID.randomUUID()));
   var proof=new TrustedClinicalAccessEvidence(scope.tenant(),scope.facility(),A,scope.patient(),Instant.now().minusSeconds(5),Instant.now().plusSeconds(60),true,true,true,true,true,true,true,Set.of("encounter.provision"));
   new LongitudinalJdbcProvisioning(runtimeSource(),keys(KEY)).initialize(id,proof,scope,Instant.now());},"provisioning needs patient-scoped authorisation");
 }

 @Test void evidenceRowsAreAppendOnlyAndTheRuntimeRoleCannotRewriteHistory()throws Exception{
  ready();provision(scope);var c=core(KEY);EncounterActions.run(c,scope,a,cmd(0),"encounter.checkin",Map.of());
  for(String sql:List.of("UPDATE medicuria_longitudinal_events_quarantine SET action='x'","DELETE FROM medicuria_longitudinal_events_quarantine","UPDATE medicuria_longitudinal_receipts_quarantine SET revision=revision",
    "DELETE FROM medicuria_longitudinal_receipts_quarantine","UPDATE medicuria_longitudinal_outbox_quarantine SET published_at=now()","DELETE FROM medicuria_longitudinal_outbox_quarantine","DELETE FROM medicuria_longitudinal_cases_quarantine")){
   try(Connection raw=DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"))){
    raw.setAutoCommit(false);LongitudinalJdbcScope.install(raw,scope);
    var e=assertThrows(SQLException.class,()->{try(Statement st=raw.createStatement()){st.execute(sql);}},sql);
    assertEquals("42501",e.getSQLState(),sql);
   }
  }
  assertEquals(1L,rows("medicuria_longitudinal_events_quarantine",scope));
  assertThrows(SQLException.class,()->{try(Connection ad=admin();Statement st=ad.createStatement()){st.execute("UPDATE medicuria_longitudinal_events_quarantine SET action='tamper'");}},"even the owner is blocked by the immutability trigger");
 }

 @Test void tamperedCiphertextWrongKeyAndTruncatedEvidenceFailClosed()throws Exception{
  ready();provision(scope);var c=core(KEY);
  EncounterActions.run(c,scope,a,cmd(0),"encounter.checkin",Map.of());EncounterActions.run(c,scope,a,cmd(1),"encounter.activate",Map.of());
  assertThrows(Exception.class,()->EncounterActions.run(core(OTHER),scope,a,cmd(2),"encounter.assign_clinician",Map.of("clinicianId",A.toString())),"a different key cannot open the snapshot");
  try(Connection ad=admin();PreparedStatement p=ad.prepareStatement("UPDATE medicuria_longitudinal_cases_quarantine SET encrypted_snapshot=set_byte(encrypted_snapshot,40,get_byte(encrypted_snapshot,40)#255) WHERE encounter_id=?")){p.setObject(1,scope.encounter());assertEquals(1,p.executeUpdate());}
  assertThrows(Exception.class,()->EncounterActions.run(core(KEY),scope,a,cmd(2),"encounter.assign_clinician",Map.of("clinicianId",A.toString())),"a flipped ciphertext byte is detected (AES-GCM + scope-bound AAD)");
  Scope second=new Scope(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID());
  provision(second);var c2=core(KEY);EncounterActions.run(c2,second,a,cmd(0),"encounter.checkin",Map.of());
  try(Connection ad=admin();PreparedStatement p=ad.prepareStatement("DELETE FROM medicuria_longitudinal_outbox_quarantine WHERE encounter_id=?")){p.setObject(1,second.encounter());assertEquals(1,p.executeUpdate());}
  assertThrows(SecurityException.class,()->EncounterActions.run(core(KEY),second,a,cmd(1),"encounter.activate",Map.of()),"a missing outbox row breaks ledger verification");
 }

 @Test void provisioningIsIdempotentAndRefusesAnUnapprovedActor()throws Exception{
  ready();provision(scope);
  assertThrows(Exception.class,()->provision(scope),"second provisioning of the same case is refused");
  assertEquals(1L,count("SELECT count(*) FROM medicuria_longitudinal_cases_quarantine WHERE encounter_id=?",scope.encounter()));
  Scope s2=new Scope(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID());
  var id=new TrustedAccessContext(s2.tenant(),s2.facility(),A,Set.of("encounter.provision"),Set.of(s2.patient()));
  var proof=new TrustedClinicalAccessEvidence(s2.tenant(),s2.facility(),A,s2.patient(),Instant.now().minusSeconds(5),Instant.now().plusSeconds(60),true,true,false,true,true,true,true,Set.of("encounter.provision"));
  assertThrows(SecurityException.class,()->new LongitudinalJdbcProvisioning(runtimeSource(),keys(KEY)).initialize(id,proof,s2,Instant.now()),"inactive shift evidence is refused");
  assertEquals(0L,count("SELECT count(*) FROM medicuria_longitudinal_cases_quarantine WHERE encounter_id=?",s2.encounter()));
 }
}
