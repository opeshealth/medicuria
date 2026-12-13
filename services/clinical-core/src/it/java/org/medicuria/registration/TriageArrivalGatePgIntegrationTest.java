package org.medicuria.registration;

import org.medicuria.triage.*;

import java.sql.*;
import java.time.*;
import java.util.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.postgresql.ds.PGSimpleDataSource;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedClinicalAccessEvidence;
import static org.junit.jupiter.api.Assertions.*;

/** M03 plain arrival existence gate (TriagePatientGate over M01 PatientExistence) on REAL PostgreSQL 18.6 as the restricted runtime role. Synthetic patients only. */
final class TriageArrivalGatePgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static PGSimpleDataSource runtimeSource(){var d=new PGSimpleDataSource();d.setUrl(env("MEDICURIA_CC_TEST_JDBC_URL"));d.setUser(env("MEDICURIA_CC_TEST_DB_USER"));d.setPassword(env("MEDICURIA_CC_TEST_DB_PASSWORD"));return d;}
 private static final SecretKey KEY=new SecretKeySpec(new byte[32],"AES");
 private static final TriageJdbcPersistence.KeyResolver KEYS=new TriageJdbcPersistence.KeyResolver(){
  public SecretKey activeKey(){return KEY;} public SecretKey resolve(String id){return KEY;} public String activeId(){return "kms-dev-test-01";}};
 private static final Set<String> REG=Set.of("patient:register","patient:read","patient:identity-review","patient:merge-request","patient:merge-decide");
 private static final Set<String> TRI=Set.of("triage:intake","triage:read");
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final Instant now=Instant.now();

 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private RegistrationJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private UUID register(TrustedAccessContext a,String name)throws Exception{
  var draft=new RegistrationDraft(name,LocalDate.of(1990,5,17),null,RegistrationDraft.BirthInformation.KNOWN,"en",true,RegistrationDraft.AdministrativeSex.FEMALE);
  var cmd=new RegistrationCommand(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),new byte[32],draft,now);
  assertEquals(RegistrationJdbc.State.COMMITTED,new RegistrationJdbc(scoped(a)).create(a,cmd,true,true,true,false,now).state());
  return cmd.patientId();
 }
 /** Gate that opens a fresh scoped connection for the CALLER's own scope on every probe. */
 private TriageCommandCoordinator.PatientGate gate(){
  return new TriagePatientGate(a->new PatientExistence(scoped(a)))::requireActive;
 }
 private String arrive(TriageCommandCoordinator co,TrustedAccessContext who,UUID patient){
  Instant n=Instant.now();var ev=new TrustedClinicalAccessEvidence(who.tenantId(),who.facilityId(),who.actorId(),patient,n.minusSeconds(600),n.plusSeconds(600),true,true,true,true,true,true,true,who.capabilities());
  try{co.arrive(who,ev,new TriagePersistencePort.Scope(who.tenantId(),who.facilityId(),patient,UUID.randomUUID()),new TriageCommand(UUID.randomUUID(),who.actorId(),n,0,"r"),null);return "OK";}
  catch(SecurityException e){return e.getMessage();}
 }

 @Test void arrivalIsRefusedForMergedForeignAndUnknownPatientsWithOneNonLeakingErrorAndNothingWritten()throws Exception{
  ready();
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"G1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"G2-"+fac2);
  }
  var reg=new TrustedAccessContext(tenant,fac,UUID.randomUUID(),REG,Set.of());
  UUID live=register(reg,"Gate Live"),src=register(reg,"Gate Source"),tgt=register(reg,"Gate Target");
  var maker=new TrustedAccessContext(tenant,fac,UUID.randomUUID(),REG,Set.of());var checker=new TrustedAccessContext(tenant,fac,UUID.randomUUID(),REG,Set.of());
  UUID req=UUID.randomUUID();
  new PatientIdentityJdbc(scoped(maker)).requestMerge(maker,UUID.randomUUID(),req,src,tgt,"evidence-ref-0001",now);
  new PatientIdentityJdbc(scoped(checker)).decideMerge(checker,UUID.randomUUID(),req,true,"CONFIRMED_SAME",now);
  UUID unknown=UUID.randomUUID();
  var nurse=new TrustedAccessContext(tenant,fac,UUID.randomUUID(),TRI,Set.of(live,src,tgt,unknown));
  var otherFacility=new TrustedAccessContext(tenant,fac2,UUID.randomUUID(),TRI,Set.of(live));
  var port=new TriageJdbcPersistence(runtimeSource(),KEYS);
  var gated=new TriageCommandCoordinator(port,gate());
  assertEquals("OK",arrive(gated,nurse,live),"an active patient of the caller facility can arrive");
  String merged=arrive(gated,nurse,src),absent=arrive(gated,nurse,unknown),foreign=arrive(gated,otherFacility,live);
  assertEquals("triage resource unavailable",merged);
  assertEquals(merged,absent,"merged and unknown are indistinguishable");
  assertEquals(merged,foreign,"another facility cannot learn the patient exists");
  assertFalse(merged.contains(tgt.toString()),"the merge target is never exposed");
  assertEquals(1L,count("SELECT count(*) FROM medicuria_triage_secure_cases_quarantine WHERE patient_id IN (?,?,?)",live,src,unknown),"only the active patient got a case");
  assertEquals(0L,count("SELECT count(*) FROM medicuria_triage_secure_cases_quarantine WHERE patient_id=?",src));
  // the merge target (ACTIVE) is the correct place to arrive
  assertEquals("OK",arrive(gated,nurse,tgt));
 }
}
