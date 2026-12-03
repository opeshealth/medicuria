package org.medicuria.facility;

import java.lang.reflect.Proxy;
import java.sql.*;
import java.time.Instant;
import java.util.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.longitudinal.*;
import org.medicuria.longitudinal.ClinicalCaseCore.*;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedClinicalAccessEvidence;
import static org.junit.jupiter.api.Assertions.*;

/** M04: the production StateLoader over the REAL encrypted aggregate (LongitudinalJdbcPersistence, restricted role, FORCE RLS). Synthetic data only. */
final class PersistenceStateLoaderPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static DataSource source(){
  return (DataSource)Proxy.newProxyInstance(DataSource.class.getClassLoader(),new Class<?>[]{DataSource.class},(p,m,a)->{
   if(m.getName().equals("getConnection"))return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));
   throw new UnsupportedOperationException(m.getName());});
 }
 private static LongitudinalEnvelopeCrypto.KeyResolver keys(byte fill){
  SecretKey k=new SecretKeySpec(java.util.stream.IntStream.range(0,32).collect(()->new byte[32],(b,i)->b[i]=fill,(x,y)->{}),"AES");
  return new LongitudinalEnvelopeCrypto.KeyResolver(){public String activeId(){return "kms-test";}public SecretKey activeKey(){return k;}
   public SecretKey resolve(String id){if(!"kms-test".equals(id))throw new SecurityException("unknown key");return k;}};
 }
 private final UUID A=UUID.randomUUID(),B=UUID.randomUUID();
 private final Scope scope=new Scope(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID());
 private final Actor requester=new Actor(A,Set.of("encounter.write","encounter.assign"));
 private final Actor approver=new Actor(B,Set.of("encounter.write","encounter.admission.approve"));
 private final Instant base=Instant.parse("2026-10-31T09:00:00Z");
 private int tick;

 private void provision(){
  Instant now=Instant.now();
  var id=new TrustedAccessContext(scope.tenant(),scope.facility(),A,Set.of("encounter.provision"),Set.of(scope.patient()));
  var proof=new TrustedClinicalAccessEvidence(scope.tenant(),scope.facility(),A,scope.patient(),now.minusSeconds(10),now.plusSeconds(60),true,true,true,true,true,true,true,Set.of("encounter.provision"));
  org.medicuria.longitudinal.TestScopeSeed.seed(scope);
  new LongitudinalJdbcProvisioning(source(),keys((byte)7)).initialize(id,proof,scope,now);
 }
 private long revision()throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT revision FROM medicuria_longitudinal_cases_quarantine WHERE encounter_id=?")){s.setObject(1,scope.encounter());try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private void step(ClinicalCaseCore c,Actor who,String op,Map<String,String> arg)throws SQLException{
  EncounterActions.run(c,scope,who,new Command(UUID.randomUUID(),revision(),base.plusSeconds(++tick)),op,arg);
 }
 private TrustedAccessContext actor(Scope s){return new TrustedAccessContext(s.tenant(),s.facility(),UUID.randomUUID(),Set.of(),Set.of());}

 @Test void theLoaderReadsTheRealAggregateAndTheSeamProjectsAdmissionFacts()throws Exception{
  ready();provision();var persistence=new LongitudinalJdbcPersistence(source(),keys((byte)7));var c=new ClinicalCaseCore(persistence);
  var gateway=new EncounterAdmissionGateway.CaseStateGateway(new PersistenceStateLoader(persistence));
  step(c,requester,"encounter.checkin",Map.of());step(c,requester,"encounter.activate",Map.of());
  step(c,requester,"encounter.request_admission",Map.of("reason","observation admission (synthetic)"));
  var before=gateway.admissionOf(actor(scope),scope.encounter(),scope.patient()).orElseThrow();
  assertEquals(Stage.ACTIVE,before.stage());assertFalse(before.admissionApproved());assertNull(before.proposedBedId());
  UUID bed=UUID.randomUUID();
  step(c,approver,"encounter.approve_admission",Map.of());step(c,requester,"encounter.propose_bed",Map.of("bedId",bed.toString()));
  var after=gateway.admissionOf(actor(scope),scope.encounter(),scope.patient()).orElseThrow();
  assertTrue(after.admissionApproved());assertEquals(bed,after.proposedBedId());assertEquals(scope.patient(),after.patientId());
 }

 @Test void scopeIsExactAndEverythingElseIsEmptyOrFailsClosed()throws Exception{
  ready();provision();var persistence=new LongitudinalJdbcPersistence(source(),keys((byte)7));var loader=new PersistenceStateLoader(persistence);
  assertTrue(loader.load(scope).isPresent());
  assertTrue(loader.load(new Scope(UUID.randomUUID(),scope.facility(),scope.patient(),scope.encounter())).isEmpty(),"other tenant");
  assertTrue(loader.load(new Scope(scope.tenant(),UUID.randomUUID(),scope.patient(),scope.encounter())).isEmpty(),"other facility");
  assertTrue(loader.load(new Scope(scope.tenant(),scope.facility(),UUID.randomUUID(),scope.encounter())).isEmpty(),"other patient, same encounter id");
  assertTrue(loader.load(new Scope(scope.tenant(),scope.facility(),scope.patient(),UUID.randomUUID())).isEmpty(),"unknown encounter");
  // wrong key custody: decrypt must fail, not return a state
  assertThrows(RuntimeException.class,()->new PersistenceStateLoader(new LongitudinalJdbcPersistence(source(),keys((byte)9))).load(scope));
 }

 @Test void tamperedEvidenceOrSnapshotPropagatesAsAFailureNotAState()throws Exception{
  ready();provision();var persistence=new LongitudinalJdbcPersistence(source(),keys((byte)7));var c=new ClinicalCaseCore(persistence);
  step(c,requester,"encounter.checkin",Map.of());
  try(Connection a=admin()){
   try(Statement st=a.createStatement()){st.execute("SET session_replication_role = replica");} // test-only: bypass the append-only trigger to simulate out-of-band tampering
   try(PreparedStatement s=a.prepareStatement("UPDATE medicuria_longitudinal_events_quarantine SET event_hash=? WHERE encounter_id=?")){
    s.setString(1,"0".repeat(64));s.setObject(2,scope.encounter());assertTrue(s.executeUpdate()>=1);}}
  var gateway=new EncounterAdmissionGateway.CaseStateGateway(new PersistenceStateLoader(persistence));
  assertThrows(RuntimeException.class,()->gateway.admissionOf(actor(scope),scope.encounter(),scope.patient()));
 }
}
