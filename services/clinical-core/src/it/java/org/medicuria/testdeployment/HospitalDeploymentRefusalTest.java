package org.medicuria.testdeployment;

import java.nio.file.*;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.*;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.medicuria.hospital.HospitalDeploymentConfig;
import org.medicuria.hospital.HospitalDeploymentRefused;
import static org.junit.jupiter.api.Assertions.*;

/** The hospital mode starts only with a complete, real authorization and nothing of a test deployment beside it. No database needed. */
final class HospitalDeploymentRefusalTest {
 @TempDir Path dir;
 private Map<String,String> good()throws Exception{return HospitalFixtures.env(dir,HospitalFixtures.key());}
 private String refusal(Consumer<Map<String,String>> breakIt)throws Exception{
  var e=good();breakIt.accept(e);
  return assertThrows(HospitalDeploymentRefused.class,()->HospitalFixtures.config(e)).code();
 }
 private static Consumer<Map<String,String>> set(String k,String v){return e->e.put(k,v);}
 private static Consumer<Map<String,String>> without(String k){return e->e.remove(k);}

 @Test void aCompleteHospitalEnvironmentIsAcceptedAndPrintsNoSecret()throws Exception{
  HospitalFixtures.needsPosix();
  var cfg=HospitalFixtures.config(good());
  assertEquals(HospitalFixtures.ISSUER,cfg.issuer());assertEquals("127.0.0.1",cfg.bindHost());
  assertTrue(cfg.singleFactorAdmitted(),"staff ID and PIN is one factor and is the default");
  String said=cfg+String.join("\n",cfg.banner());
  assertFalse(said.contains("not-a-real-password"));
  assertTrue(said.contains("HPL/DIR/2027-003")&&said.contains("2027-01-14")&&said.contains("Hospital director"),"the log says who allowed it");
 }
 @Test void onlyTheExactProfileStartsIt()throws Exception{
  assertEquals("profile_not_hospital",refusal(without("MEDICURIA_PROFILE")));
  for(String v:List.of("","test-deployment","Hospital","production","hospital,test-deployment"))assertEquals("profile_not_hospital",refusal(set("MEDICURIA_PROFILE",v)),v);
 }
 @Test void everyTestSwitchBesideItIsRefused()throws Exception{
  for(String k:List.of("MEDICURIA_TEST_DEPLOYMENT","MEDICURIA_SYNTHETIC_DATA_ACK","MEDICURIA_TEST_DATA_KEY_B64","MEDICURIA_TEST_ROSTER_FILE","MEDICURIA_TEST_CELL_ID","MEDICURIA_SYNTHETIC_WEB_HOST",
    "MEDICURIA_SYNTHETIC_IN_PROCESS","MEDICURIA_DEMO_LOGIN","MEDICURIA_E2E_BFF_BACKENDS","MEDICURIA_M05_TEST_CHARTER","MEDICURIA_SIGNIN_DEMO_PASSWORD_ONLY","MEDICURIA_M11_PROGRAMMES_SYNTHETIC"))
   assertEquals("test_switch_present",refusal(set(k,"true")),k);
  assertEquals("test_switch_present",refusal(set("MEDICURIA_TEST_DEPLOYMENT","false")),"a test setting has no place here, whatever it says");
  assertEquals("test_switch_present",refusal(set("MEDICURIA_SYNTHETIC_DATA_ACK",SyntheticDeploymentConfig.ACK_PHRASE)));
  for(String k:List.of("SPRING_PROFILES_ACTIVE","MEDICURIA_ENVIRONMENT","APP_ENV","NODE_ENV","DEPLOYMENT_ENVIRONMENT"))
   for(String v:List.of("test","synthetic","demo","prod,test-deployment"))assertEquals("test_switch_present",refusal(set(k,v)),k+"="+v);
 }
 @Test void aServiceThatSaysItsMessagesAreRealIsNotATestSwitch()throws Exception{
  HospitalFixtures.needsPosix();
  var e=good();e.put("MEDICURIA_M11_PROGRAMMES_SYNTHETIC","false");e.put("MEDICURIA_TEST_DEPLOYMENT","");e.put("NODE_ENV","production");
  assertDoesNotThrow(()->HospitalFixtures.config(e));
 }
 @Test void theTestModeStaysClosedToTheHospitalSettings()throws Exception{
  var e=good();
  assertEquals("test_deployment_flag_missing",assertThrows(SyntheticDeploymentRefused.class,()->SyntheticDeploymentConfig.fromEnvironment(e)).code());
  e.put("MEDICURIA_TEST_DEPLOYMENT","true");e.put("MEDICURIA_SYNTHETIC_DATA_ACK",SyntheticDeploymentConfig.ACK_PHRASE);
  assertEquals("profile_not_test_deployment",assertThrows(SyntheticDeploymentRefused.class,()->SyntheticDeploymentConfig.fromEnvironment(e)).code());
  assertEquals("test_switch_present",assertThrows(HospitalDeploymentRefused.class,()->HospitalFixtures.config(e)).code(),"both declarations together start neither");
 }
 @Test void theAuthorizationNamesARealReferenceADayAndAJob()throws Exception{
  String ref="MEDICURIA_HOSPITAL_AUTHORIZATION_REF",date="MEDICURIA_HOSPITAL_AUTHORIZATION_DATE",job="MEDICURIA_HOSPITAL_AUTHORIZATION_JOB";
  assertEquals("authorization_reference_missing",refusal(without(ref)));assertEquals("authorization_reference_missing",refusal(set(ref,"  ")));
  assertEquals("authorization_reference_invalid",refusal(set(ref,"has spaces in it")));assertEquals("authorization_reference_invalid",refusal(set(ref,"abc")));
  for(String v:List.of("SYNTHETIC-CI-NOT-AUTHORIZED","TEST-2027-001","HPL/CI/0001","not-authorized-yet","NOT_AUTHORIZED","example-ref-1","TODO-2027","changeme","CHANGE-ME-1","XXXXXXXX","00000000"))
   assertEquals("authorization_reference_placeholder",refusal(set(ref,v)),v);
  assertEquals("authorization_date_missing",refusal(without(date)));
  for(String v:List.of("14/01/2027","2027-1-4","2027-02-30","yesterday","2027-01-14T10:00:00Z"))assertEquals("authorization_date_invalid",refusal(set(date,v)),v);
  assertEquals("authorization_date_in_future",refusal(set(date,"2027-01-16")));
  assertEquals("authorization_job_missing",refusal(without(job)));assertEquals("authorization_job_invalid",refusal(set(job,"12")));
  for(String v:List.of("todo","Test director","example"))assertEquals("authorization_job_placeholder",refusal(set(job,v)),v);
 }
 @Test void todayIsTheDayInTheHospital()throws Exception{
  HospitalFixtures.needsPosix();
  var lateEvening=Clock.fixed(Instant.parse("2027-01-15T23:30:00Z"),ZoneOffset.UTC);var e=good();e.put("MEDICURIA_HOSPITAL_AUTHORIZATION_DATE","2027-01-16");e.put("MEDICURIA_FACILITY_TIME_ZONE","Africa/Douala");
  assertDoesNotThrow(()->HospitalDeploymentConfig.fromEnvironment(e,lateEvening),"already the 16th in Douala");
  e.remove("MEDICURIA_FACILITY_TIME_ZONE");
  assertEquals("authorization_date_in_future",assertThrows(HospitalDeploymentRefused.class,()->HospitalDeploymentConfig.fromEnvironment(e,lateEvening)).code());
  e.put("MEDICURIA_FACILITY_TIME_ZONE","Nowhere/City");
  assertEquals("facility_time_zone",assertThrows(HospitalDeploymentRefused.class,()->HospitalDeploymentConfig.fromEnvironment(e,lateEvening)).code());
 }
 @Test void theIssuerIsExactlyTheInstallationsOwnAddress()throws Exception{
  String web="MEDICURIA_HOSPITAL_WEB_ADDRESS",iss="MEDICURIA_HOSPITAL_ISSUER";
  assertEquals("web_address_missing",refusal(without(web)));assertEquals("issuer_missing",refusal(without(iss)));
  for(String v:List.of("http://records.hopital-lumiere.cm","https://records.hopital-lumiere.cm/","https://records","https://u@records.hopital-lumiere.cm","https://Records.hopital-lumiere.cm","https://records.hopital-lumiere.cm:80","https://10.0.0.5x/","https://idp.synthetic.invalid","https://records.example","https://records.test","https://app.localhost"))
   assertEquals("web_address_invalid",refusal(set(web,v)),v);
  for(String v:List.of("https://accounts.google.com",HospitalFixtures.ADDRESS,HospitalFixtures.ISSUER+"/",HospitalFixtures.ADDRESS+"/realms/x","https://evil.records.hopital-lumiere.cm/oidc","http://records.hopital-lumiere.cm/oidc",HospitalFixtures.ADDRESS+":8443/oidc"))
   assertEquals("issuer_not_this_installation",refusal(set(iss,v)),v);
 }
 @Test void aNameThatSaysSyntheticNeedsTheAdoptedList()throws Exception{
  HospitalFixtures.needsPosix();
  String adopted="MEDICURIA_HOSPITAL_ADOPTED_NAMES";
  assertEquals("audience_not_adopted",refusal(set("MEDICURIA_HOSPITAL_AUDIENCE","medicuria-synthetic-clinical")));
  assertEquals("issuer_key_id_not_adopted",refusal(set("MEDICURIA_HOSPITAL_ISSUER_KID","synthetic-test-issuer-1")));
  assertEquals("data_key_id_not_adopted",refusal(set("MEDICURIA_HOSPITAL_DATA_KEY_ID","synthetic-test-key-1")));
  assertEquals("database_name_not_adopted",refusal(set("MEDICURIA_HOSPITAL_DB_URL","jdbc:postgresql://db:5432/clinical_synthetic_test")));
  var e=good();
  e.put("MEDICURIA_HOSPITAL_AUDIENCE","medicuria-synthetic-clinical");e.put("MEDICURIA_HOSPITAL_ISSUER_KID","synthetic-test-issuer-1");
  e.put("MEDICURIA_HOSPITAL_DATA_KEY_ID","synthetic-test-key-1");e.put("MEDICURIA_HOSPITAL_DB_URL","jdbc:postgresql://db:5432/clinical_synthetic_test?logServerErrorDetail=false");
  e.put(adopted,"medicuria-synthetic-clinical, synthetic-test-issuer-1,synthetic-test-key-1,clinical_synthetic_test");
  assertDoesNotThrow(()->HospitalFixtures.config(e));
  e.put(adopted,"medicuria-synthetic-clinical,synthetic-test-issuer-1,synthetic-test-key-1");
  assertEquals("database_name_not_adopted",assertThrows(HospitalDeploymentRefused.class,()->HospitalFixtures.config(e)).code());
  for(String v:List.of("*","synthetic-*","a b"))assertEquals("adopted_names_invalid",refusal(set(adopted,v)),v);
  assertEquals("adopted_name_unused",refusal(set(adopted,"medicuria-synthetic-clinical")),"the list names what is used, nothing more");
 }
 @Test void theDataKeyComesFromAStrictFileAndNeverFromAVariable()throws Exception{
  String b64=Base64.getEncoder().encodeToString(HospitalFixtures.key());
  assertEquals("data_key_in_variable",refusal(set("MEDICURIA_HOSPITAL_DATA_KEY_B64",b64)));
  assertEquals("data_key_in_variable",refusal(set("MEDICURIA_HOSPITAL_DATA_KEY",b64)));
  assertEquals("data_key_missing",refusal(without("MEDICURIA_HOSPITAL_DATA_KEY_FILE")));
  assertEquals("data_key_missing",refusal(without("MEDICURIA_HOSPITAL_DATA_KEY_ID")));
  assertEquals("data_key_file_missing",refusal(set("MEDICURIA_HOSPITAL_DATA_KEY_FILE",dir.resolve("absent").toAbsolutePath().toString())));
  assertEquals("data_key_file_missing",refusal(set("MEDICURIA_HOSPITAL_DATA_KEY_FILE","relative/key")));
  if(!HospitalFixtures.posix()){assertEquals("data_key_file_permissions",refusal(e->{}),"permissions that cannot be read are not strict");return;}
  for(String open:List.of("r--r-----","r-----r--","rw-rw----","r-x------"))
   assertEquals("data_key_file_permissions",refusal(set("MEDICURIA_HOSPITAL_DATA_KEY_FILE",HospitalFixtures.keyFile(dir,HospitalFixtures.key(),open).toString())),open);
  Path link=dir.resolve("link").toAbsolutePath();Files.createSymbolicLink(link,HospitalFixtures.keyFile(dir,HospitalFixtures.key(),"r--------"));
  assertEquals("data_key_file_missing",refusal(set("MEDICURIA_HOSPITAL_DATA_KEY_FILE",link.toString())),"a link is not the file");
  for(byte[] weak:List.of(new byte[32],new byte[16]))
   assertEquals("data_key_invalid",refusal(set("MEDICURIA_HOSPITAL_DATA_KEY_FILE",HospitalFixtures.keyFile(dir,weak,"r--------").toString())));
 }
 @Test void databaseBindAndIdentitySettingsAreAsStrictAsInTheTestMode()throws Exception{
  HospitalFixtures.needsPosix();
  assertEquals("database_url_invalid",refusal(set("MEDICURIA_HOSPITAL_DB_URL","jdbc:postgresql://db/clinical?user=postgres")));
  assertEquals("database_name_invalid",refusal(set("MEDICURIA_HOSPITAL_DB_URL","jdbc:postgresql://db/postgres")));
  for(String u:List.of("postgres","clinical_owner","db_admin"))assertEquals("database_role_unrestricted",refusal(set("MEDICURIA_HOSPITAL_DB_USER",u)),u);
  assertEquals("bind_wildcard_refused",refusal(set("MEDICURIA_HOSPITAL_BIND","0.0.0.0")));
  assertEquals("port_invalid",refusal(set("MEDICURIA_HOSPITAL_PORT","80")));
  assertEquals("service_roster_missing",refusal(without("MEDICURIA_HOSPITAL_SERVICE_ROSTER_FILE")));
  for(String k:List.of("DB_URL","DB_USER","DB_PASSWORD","CELL_ID"))assertEquals("staff_identity_missing",refusal(without("MEDICURIA_HOSPITAL_STAFF_IDENTITY_"+k)),k);
  assertEquals("cell_or_tenant_missing",refusal(without("MEDICURIA_HOSPITAL_TENANT_ID")));assertEquals("cell_or_tenant_missing",refusal(set("MEDICURIA_HOSPITAL_CELL_ID","one")));
  assertEquals("sign_in_factors_invalid",refusal(set("MEDICURIA_HOSPITAL_SIGN_IN_FACTORS","0")));
 }
 /** The shared assembly asks for its installation values under the names of the test mode; here it gets the hospital's, and never a test value. */
 @Test void theSharedAssemblyReadsTheHospitalsValues(){
  var e=Map.of("MEDICURIA_HOSPITAL_CELL_ID","of the hospital","MEDICURIA_TEST_TENANT_ID","of a test","MEDICURIA_PROFILE","hospital");
  var read=HospitalDeploymentConfig.assemblyEnvironment(e::get);
  assertEquals("of the hospital",read.apply("MEDICURIA_TEST_CELL_ID"));assertNull(read.apply("MEDICURIA_TEST_TENANT_ID"));assertEquals("hospital",read.apply("MEDICURIA_PROFILE"));
 }
 @Test void noAnswerSaysThatThereAreNoRealPatients()throws Exception{
  HospitalFixtures.needsPosix();
  var cfg=HospitalFixtures.config(good());
  assertEquals(Map.of("X-Medicuria-Deployment-Mode","hospital"),cfg.marking());
  assertFalse(cfg.testSupportRoutes());
  String all=String.join("\n",cfg.banner()).toLowerCase(Locale.ROOT);
  assertFalse(all.contains("synthetic")||all.contains("not for real patients")||all.contains("test deployment"),all);
 }
}
