package org.medicuria.testdeployment;

import java.nio.file.Path;
import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.longitudinal.LongitudinalEnvelopeCrypto;
import org.medicuria.registration.*;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** A patient's phone number written in the test mode is read and found in hospital mode, before and after a new key, on PostgreSQL with the restricted role. */
final class HospitalRecordsPgIntegrationTest {
 private static final String OLD="synthetic-test-key-1";
 @TempDir Path dir;
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),facility=UUID.randomUUID();
 private final TrustedAccessContext clerk=new TrustedAccessContext(tenant,facility,UUID.randomUUID(),
  Set.of("patient:register","patient:identity-review","patient:read",PatientAttributeService.READ,PatientAttributeService.WRITE,PatientAttributeService.SEARCH),Set.of());

 private static String env(String k){return System.getenv(k);}
 private static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private Connection scoped()throws SQLException{
  Connection c=DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));
  c.setAutoCommit(false);ScopedDbTransaction.bind(c,clerk);return c;
 }
 private PatientAttributeService store(InstallationProfile profile){
  var keys=profile.keys();byte[] token=SyntheticTestCompositionRoot.syntheticLookupKey(profile.fingerprintKey());
  return new PatientAttributeService(this::scoped,new PatientAttributeKeys(){
   @Override public LongitudinalEnvelopeCrypto.KeyResolver envelope(){return keys;}
   @Override public byte[] hmacKey(){return token.clone();}});
 }
 private void found(InstallationProfile profile,UUID patient,String phone){
  assertEquals(List.of(patient.toString()),store(profile).searchByPhone(clerk,phone,Instant.now()).stream().map(m->m.get("patientId")).toList(),phone);
  assertTrue(store(profile).list(clerk,patient,Instant.now()).toString().contains(phone),phone);
 }
 private UUID register()throws Exception{
  try(Connection c=DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"))){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,facility,"HM-"+facility);
  }
  return RegisteredPatientFixture.register(this::scoped,clerk,"Hospital Mode");
 }

 @Test void aNumberWrittenBeforeIsFoundAfterTheChangeAndAfterANewKey()throws Exception{
  Assumptions.assumeTrue("1".equals(env("MEDICURIA_CC_PG_TEST")));HospitalFixtures.needsPosix();
  byte[] key=HospitalFixtures.key();UUID patient=register();
  var test=SyntheticFixtures.env(SyntheticFixtures.rosterFile(dir,SyntheticFixtures.HEADER+SyntheticFixtures.rosterLine(1,UUID.randomUUID(),tenant,facility,"bed:read","",true,true,false)));
  test.put("MEDICURIA_TEST_DATA_KEY_ID",OLD);test.put("MEDICURIA_TEST_DATA_KEY_B64",Base64.getEncoder().encodeToString(key));
  store(SyntheticDeploymentConfig.fromEnvironment(test)).add(clerk,UUID.randomUUID(),patient,"CONTACT","PHONE",null,Map.of("value","611222333"),Instant.now());

  var same=HospitalFixtures.env(dir,key);same.put("MEDICURIA_HOSPITAL_DATA_KEY_ID",OLD);same.put("MEDICURIA_HOSPITAL_ADOPTED_NAMES",OLD);
  found(HospitalFixtures.config(same),patient,"611222333");

  var renewed=HospitalFixtures.env(dir,HospitalFixtures.key());renewed.put("MEDICURIA_HOSPITAL_ADOPTED_NAMES",OLD);renewed.put("MEDICURIA_HOSPITAL_SEARCH_KEY_ID",OLD);
  renewed.put("MEDICURIA_HOSPITAL_RETIRED_DATA_KEYS",OLD+"="+HospitalFixtures.keyFile(dir,key,"r--------"));
  var after=HospitalFixtures.config(renewed);
  found(after,patient,"611222333");
  store(after).add(clerk,UUID.randomUUID(),patient,"CONTACT","PHONE",null,Map.of("value","655444333"),Instant.now());
  found(after,patient,"655444333");
 }
}
