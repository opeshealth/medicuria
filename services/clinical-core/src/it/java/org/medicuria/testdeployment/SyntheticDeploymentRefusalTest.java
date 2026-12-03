package org.medicuria.testdeployment;

import java.nio.file.Path;
import java.util.*;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import static org.junit.jupiter.api.Assertions.*;

/** Negative tests of the start-up gate: the synthetic composition refuses unless EVERY switch and pin is right. No database needed. */
final class SyntheticDeploymentRefusalTest {
 @TempDir Path dir;

 private Map<String,String> good()throws Exception{
  return SyntheticFixtures.env(SyntheticFixtures.rosterFile(dir,SyntheticFixtures.HEADER+SyntheticFixtures.rosterLine(1,UUID.randomUUID(),SyntheticFixtures.TENANT,SyntheticFixtures.FACILITY,"bed:read","",true,true,false)));
 }
 private String refusal(Consumer<Map<String,String>> breakIt)throws Exception{
  var e=good();breakIt.accept(e);
  return assertThrows(SyntheticDeploymentRefused.class,()->SyntheticDeploymentConfig.fromEnvironment(e)).code();
 }

 @Test void aCompleteSyntheticEnvironmentIsAccepted()throws Exception{
  var cfg=SyntheticDeploymentConfig.fromEnvironment(good());
  assertEquals("127.0.0.1",cfg.bindHost());assertFalse(cfg.bindsBeyondLoopback());
  assertFalse(cfg.toString().contains("not-a-real-password"),"secrets are never printed");
  assertFalse(cfg.toString().contains(SyntheticFixtures.KEY.modulusB64Url()));
 }

 @Test void refusesWithoutTheTestDeploymentFlagInEveryWrongSpelling()throws Exception{
  assertEquals("test_deployment_flag_missing",refusal(e->e.remove("MEDICURIA_TEST_DEPLOYMENT")));
  for(String v:List.of("","TRUE","True","1","yes","on","false","true ;"))
   assertEquals("test_deployment_flag_missing",refusal(e->e.put("MEDICURIA_TEST_DEPLOYMENT",v)),"value "+v);
 }
 @Test void refusesWithoutTheExactSyntheticDataAcknowledgement()throws Exception{
  assertEquals("synthetic_data_acknowledgement_missing",refusal(e->e.remove("MEDICURIA_SYNTHETIC_DATA_ACK")));
  for(String v:List.of("true","yes","i-acknowledge-synthetic-data-only-no-real-patients",SyntheticDeploymentConfig.ACK_PHRASE+"x",""))
   assertEquals("synthetic_data_acknowledgement_missing",refusal(e->e.put("MEDICURIA_SYNTHETIC_DATA_ACK",v)),"value "+v);
 }
 @Test void cannotBeEnabledInAProductionProfileWhateverTheOtherSwitchesSay()throws Exception{
  for(String k:List.of("MEDICURIA_PROFILE","SPRING_PROFILES_ACTIVE","MEDICURIA_ENVIRONMENT","APP_ENV","NODE_ENV","DEPLOYMENT_ENVIRONMENT"))
   for(String v:List.of("production","prod","Production","live","preprod","test-deployment,prod","staging-prod"))
    assertEquals("production_profile_refused",refusal(e->e.put(k,v)),k+"="+v);
  assertEquals("profile_not_test_deployment",refusal(e->e.remove("MEDICURIA_PROFILE")),"an unset profile is not enough: allow-list, not deny-list");
  assertEquals("profile_not_test_deployment",refusal(e->e.put("MEDICURIA_PROFILE","staging")));
  assertEquals("profile_not_test_deployment",refusal(e->e.put("MEDICURIA_PROFILE","dev")));
 }
 @Test void aTotallyEmptyEnvironmentIsTheProductionDefaultAndIsRefused()throws Exception{
  assertEquals("test_deployment_flag_missing",assertThrows(SyntheticDeploymentRefused.class,()->SyntheticDeploymentConfig.fromEnvironment(Map.of())).code());
  assertThrows(SyntheticDeploymentRefused.class,()->SyntheticDeploymentConfig.requireTestSwitches(Map.of()));
  assertThrows(SyntheticDeploymentRefused.class,()->SyntheticDeploymentConfig.requireTestSwitches(Map.of("MEDICURIA_TEST_DEPLOYMENT","true")),"the key and token tooling needs the same switches");
 }
 @Test void refusesRealLookingOrNonSyntheticIssuers()throws Exception{
  for(String issuer:List.of("https://accounts.google.com","https://login.microsoftonline.com/tenant/v2.0","https://dev-123456.okta.com","https://idp.hospital.example.org",
    "https://auth.example.com","https://keycloak.synthetic.invalid","https://login.synthetic-test.microsoftonline.com","http://idp.synthetic.invalid","https://idp.synthetic.invalid/",
    "https://idp.synthetic.invalid:8443","https://user@idp.synthetic.invalid","https://idp.test","https://idp.synthetic.com","https://synthetic.invalid.evil.com","urn:medicuria:synthetic","",
    "https://sso.health.gov.synthetic.invalid","https://idp.synthetic.invalid?x=1"))
   assertTrue(Set.of("issuer_not_synthetic","issuer_looks_real","issuer_missing").contains(refusal(e->e.put("MEDICURIA_TEST_ISSUER",issuer))),issuer);
  assertEquals("issuer_missing",refusal(e->e.remove("MEDICURIA_TEST_ISSUER")));
  assertDoesNotThrow(()->SyntheticDeploymentConfig.requireSyntheticIssuer("https://idp.synthetic-issuer.invalid"));
  assertDoesNotThrow(()->SyntheticDeploymentConfig.requireSyntheticIssuer("https://oidc.test-cell.example"));
 }
 @Test void refusesNonSyntheticAudienceKeyIdsAndWeakOrMalformedKeys()throws Exception{
  assertEquals("audience_not_synthetic",refusal(e->e.put("MEDICURIA_TEST_AUDIENCE","medicuria-clinical-prod")));
  assertEquals("issuer_key_id_not_synthetic",refusal(e->e.put("MEDICURIA_TEST_ISSUER_KID","prod-signing-key-2026")));
  assertEquals("data_key_id_not_synthetic",refusal(e->e.put("MEDICURIA_TEST_DATA_KEY_ID","kms-prod-key-1")));
  assertEquals("data_key_invalid",refusal(e->e.put("MEDICURIA_TEST_DATA_KEY_B64",Base64.getEncoder().encodeToString(new byte[32]))),"all-zero key");
  assertEquals("data_key_invalid",refusal(e->e.put("MEDICURIA_TEST_DATA_KEY_B64",Base64.getEncoder().encodeToString(new byte[16]))));
  assertEquals("data_key_invalid",refusal(e->e.put("MEDICURIA_TEST_DATA_KEY_B64","@@@")));
  assertEquals("issuer_key_invalid",refusal(e->e.put("MEDICURIA_TEST_ISSUER_JWK_N",Base64.getUrlEncoder().withoutPadding().encodeToString(new byte[64]))));
  assertEquals("issuer_key_thumbprint_invalid",refusal(e->e.put("MEDICURIA_TEST_ISSUER_JWK_THUMBPRINT","short")));
  assertEquals("roster_missing",refusal(e->e.put("MEDICURIA_TEST_ROSTER_FILE",dir.resolve("absent.txt").toString())));
 }
 @Test void refusesNonSyntheticDatabasesPrivilegedLoginsAndWildcardBinds()throws Exception{
  for(String db:List.of("medicuria_prod","clinical","postgres","synthetic_live"))
   assertEquals("database_not_synthetic",refusal(e->e.put("MEDICURIA_TEST_DB_URL","jdbc:postgresql://db:5432/"+db)),db);
  assertEquals("database_url_invalid",refusal(e->e.put("MEDICURIA_TEST_DB_URL","jdbc:mysql://127.0.0.1/synthetic_test")));
  assertEquals("database_url_invalid",refusal(e->e.put("MEDICURIA_TEST_DB_URL","jdbc:postgresql://127.0.0.1/synthetic_test?sslmode=disable&user=postgres")));
  for(String u:List.of("postgres","clinical_owner","db_admin"))assertEquals("database_role_unrestricted",refusal(e->e.put("MEDICURIA_TEST_DB_USER",u)),u);
  assertEquals("bind_wildcard_refused",refusal(e->e.put("MEDICURIA_TEST_BIND","0.0.0.0")));
  assertEquals("bind_wildcard_refused",refusal(e->e.put("MEDICURIA_TEST_BIND","::")));
  assertEquals("port_invalid",refusal(e->e.put("MEDICURIA_TEST_PORT","80")));
  assertEquals("port_invalid",refusal(e->e.put("MEDICURIA_TEST_PORT","abc")));
  var priv=good();priv.put("MEDICURIA_TEST_BIND","10.20.30.40");
  assertTrue(SyntheticDeploymentConfig.fromEnvironment(priv).bindsBeyondLoopback(),"a private interface is allowed but flagged in the banner");
 }

 @Test void theBannerIsConspicuousAndNamesEveryTestOnlyStandIn()throws Exception{
  var priv=good();priv.put("MEDICURIA_TEST_BIND","10.20.30.40");
  var cfg=SyntheticDeploymentConfig.fromEnvironment(priv);
  String all=String.join("\n",SyntheticTestCompositionRoot.banner(cfg));
  assertTrue(all.contains("SYNTHETIC-DATA TEST DEPLOYMENT")&&all.contains("NOT FOR REAL PATIENTS")&&all.contains("NOT A PRODUCTION AUTHENTICATION PATH"));
  assertTrue(all.contains("TEST-ONLY issuer")&&all.contains("SYNTHETIC key")&&all.contains("SYNTHETIC file"));
  assertTrue(all.contains("non-loopback"));
  assertTrue(SyntheticTestCompositionRoot.banner(cfg).get(0).startsWith("!!!!!!!!"));
  assertFalse(all.contains("not-a-real-password"));
 }
}
