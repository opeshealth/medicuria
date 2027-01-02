package org.medicuria.testdeployment;

import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.medicuria.hospital.HospitalDeploymentRefused;
import org.medicuria.longitudinal.ClinicalCaseCore;
import org.medicuria.longitudinal.LongitudinalEnvelopeCrypto;
import org.medicuria.triage.TriageEnvelopeCrypto;
import static org.junit.jupiter.api.Assertions.*;

/** What was sealed before stays readable and searchable in hospital mode, and a new key can be brought in without losing it. Crypto only: no database. */
final class HospitalKeysTest {
 private static final String OLD="synthetic-test-key-1";
 private static final byte[] CLEAR="a sealed picture".getBytes(StandardCharsets.UTF_8);
 @TempDir Path dir;
 private final ClinicalCaseCore.Scope scope=new ClinicalCaseCore.Scope(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID());

 private SyntheticDeploymentConfig before(byte[] key)throws Exception{
  var e=SyntheticFixtures.env(SyntheticFixtures.rosterFile(dir,SyntheticFixtures.HEADER+SyntheticFixtures.rosterLine(1,UUID.randomUUID(),SyntheticFixtures.TENANT,SyntheticFixtures.FACILITY,"bed:read","",true,true,false)));
  e.put("MEDICURIA_TEST_DATA_KEY_ID",OLD);e.put("MEDICURIA_TEST_DATA_KEY_B64",Base64.getEncoder().encodeToString(key));
  return SyntheticDeploymentConfig.fromEnvironment(e);
 }
 private Map<String,String> adopted(byte[] key)throws Exception{
  var e=HospitalFixtures.env(dir,key);e.put("MEDICURIA_HOSPITAL_DATA_KEY_ID",OLD);e.put("MEDICURIA_HOSPITAL_ADOPTED_NAMES",OLD);return e;
 }
 private LongitudinalEnvelopeCrypto.Envelope seal(InstallationProfile.Keys k,long revision){
  return LongitudinalEnvelopeCrypto.seal(new LongitudinalEnvelopeCrypto.Context(scope,revision,k.activeId()),CLEAR,k.activeKey());
 }
 private byte[] open(InstallationProfile.Keys k,LongitudinalEnvelopeCrypto.Envelope e,long revision){
  return LongitudinalEnvelopeCrypto.open(new LongitudinalEnvelopeCrypto.Context(scope,revision,e.keyId()),e,k.resolve(e.keyId()));
 }

 @Test void aRecordSealedByTheTestRootOpensAndIsSealedAgain()throws Exception{
  HospitalFixtures.needsPosix();byte[] key=HospitalFixtures.key();
  var old=before(key).keys();var now=HospitalFixtures.config(adopted(key)).keys();
  assertArrayEquals(CLEAR,open(now,seal(old,3),3));
  var again=seal(now,4);assertEquals(OLD,again.keyId(),"the id is bound into the encryption and stays");assertArrayEquals(CLEAR,open(old,again,4));
  var triage=new TriageEnvelopeCrypto.Scope(scope.tenant(),scope.facility(),scope.patient(),UUID.randomUUID(),2);
  assertArrayEquals(CLEAR,TriageEnvelopeCrypto.open(triage,TriageEnvelopeCrypto.seal(triage,old.activeId(),old.activeKey(),CLEAR),now.resolve(OLD)));
 }
 @Test void theSearchAndFingerprintKeysAreTheSameBytes()throws Exception{
  HospitalFixtures.needsPosix();byte[] key=HospitalFixtures.key();
  var old=before(key);var now=HospitalFixtures.config(adopted(key));
  assertArrayEquals(key,now.fingerprintKey());
  assertArrayEquals(SyntheticTestCompositionRoot.syntheticLookupKey(old.fingerprintKey()),SyntheticTestCompositionRoot.syntheticLookupKey(now.fingerprintKey()));
 }
 @Test void aNewKeySealsWhileTheRetiredOneStillOpensAndSearchDoesNotMove()throws Exception{
  HospitalFixtures.needsPosix();byte[] key=HospitalFixtures.key();
  var old=before(key).keys();
  var e=HospitalFixtures.env(dir,HospitalFixtures.key());
  e.put("MEDICURIA_HOSPITAL_RETIRED_DATA_KEYS",OLD+"="+HospitalFixtures.keyFile(dir,key,"r--------"));e.put("MEDICURIA_HOSPITAL_ADOPTED_NAMES",OLD);
  assertEquals("search_key_id_missing",assertThrows(HospitalDeploymentRefused.class,()->HospitalFixtures.config(e)).code(),"with two keys the one that search uses is named");
  e.put("MEDICURIA_HOSPITAL_SEARCH_KEY_ID","another-key");
  assertEquals("search_key_id_unknown",assertThrows(HospitalDeploymentRefused.class,()->HospitalFixtures.config(e)).code());
  e.put("MEDICURIA_HOSPITAL_SEARCH_KEY_ID",OLD);
  var cfg=HospitalFixtures.config(e);var now=cfg.keys();
  assertArrayEquals(CLEAR,open(now,seal(old,1),1));
  var fresh=seal(now,2);assertEquals(HospitalFixtures.KEY_ID,fresh.keyId());assertArrayEquals(CLEAR,open(now,fresh,2));
  assertArrayEquals(key,cfg.fingerprintKey());
  assertThrows(SecurityException.class,()->now.resolve("unknown-key"));
 }
 @Test void retiredKeysAreCheckedLikeTheActiveOne()throws Exception{
  HospitalFixtures.needsPosix();
  var e=HospitalFixtures.env(dir,HospitalFixtures.key());Path file=HospitalFixtures.keyFile(dir,HospitalFixtures.key(),"r--------"),open=HospitalFixtures.keyFile(dir,HospitalFixtures.key(),"r--r--r--");
  for(var c:Map.of("no-file","retired_keys_invalid",HospitalFixtures.KEY_ID+"="+file,"retired_keys_invalid","hpl-key-0="+open,"data_key_file_permissions",OLD+"="+file,"data_key_id_not_adopted").entrySet()){
   e.put("MEDICURIA_HOSPITAL_RETIRED_DATA_KEYS",c.getKey());
   assertEquals(c.getValue(),assertThrows(HospitalDeploymentRefused.class,()->HospitalFixtures.config(e)).code(),c.getKey());
  }
 }
}
