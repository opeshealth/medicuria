package org.medicuria.production;

import java.time.Clock;
import java.util.*;
import java.util.function.Consumer;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** Start-up gate with no database: each case breaks exactly one input of a complete configuration and expects its stable refusal code. Synthetic values only. */
final class ProductionStartupRefusalTest {
 private static final String THUMB="A".repeat(43);

 static Map<String,String> good(){
  Map<String,String> e=new HashMap<>();
  e.put("MEDICURIA_DEPLOYMENT_PROFILE","nonproduction");
  e.put("MEDICURIA_CELL_ID",UUID.randomUUID().toString());
  e.put("MEDICURIA_CELL_TENANT_ID",UUID.randomUUID().toString());
  e.put("MEDICURIA_CLINICAL_BIND","127.0.0.1");
  e.put("MEDICURIA_CLINICAL_PORT","18480");
  e.put("MEDICURIA_CLINICAL_DB_URL","jdbc:postgresql://127.0.0.1:5432/clinical");
  e.put("MEDICURIA_CLINICAL_DB_USER","medicuria_clinical_runtime");
  e.put("MEDICURIA_CLINICAL_DB_PASSWORD","synthetic-not-a-secret");
  e.put("MEDICURIA_ROSTER_DB_URL","jdbc:postgresql://127.0.0.1:5432/identity");
  e.put("MEDICURIA_ROSTER_DB_USER","clinical_roster_login");
  e.put("MEDICURIA_ROSTER_DB_PASSWORD","synthetic-not-a-secret");
  e.put("MEDICURIA_OIDC_ISSUER","https://idp.synthetic.invalid/realm");
  e.put("MEDICURIA_OIDC_AUDIENCE","medicuria-clinical");
  e.put("MEDICURIA_OIDC_JWKS_URI","https://idp.synthetic.invalid/realm/protocol/certs");
  e.put("MEDICURIA_OIDC_JWKS_PINS","key-00001="+THUMB);
  e.put("MEDICURIA_OIDC_MAX_LOGIN_AGE_SECONDS","3600");
  e.put("MEDICURIA_KMS_PROVIDER","file-nonprod");
  e.put("MEDICURIA_KMS_LONGITUDINAL_KEY_ID","nonprod-long");
  e.put("MEDICURIA_KMS_TRIAGE_KEY_ID","nonprod-triage");
  e.put("MEDICURIA_KMS_FINGERPRINT_KEY_ID","nonprod-fp");
  e.put("MEDICURIA_KMS_QUARANTINE_KEY_ID","nonprod-q");
  return e;
 }
 private static String refusal(Consumer<Map<String,String>> breakIt){
  var e=good();breakIt.accept(e);
  return assertThrows(ProductionStartupRefused.class,()->ProductionConfig.fromEnvironment(e)).code();
 }

 @Test void aCompleteConfigurationIsAcceptedAndNeverPrintsSecrets(){
  var c=ProductionConfig.fromEnvironment(good());
  assertFalse(c.production());
  assertFalse(c.toString().contains("synthetic-not-a-secret"));
  assertFalse(c.clinicalDb().toString().contains("synthetic-not-a-secret"));
 }
 @Test void anEmptyEnvironmentRefuses(){
  assertEquals("profile_missing",assertThrows(ProductionStartupRefused.class,()->ProductionConfig.fromEnvironment(Map.of())).code());
 }
 @Test void everyRequiredVariableRefusesWhenMissing(){
  Map<String,String> expected=new LinkedHashMap<>();
  expected.put("MEDICURIA_DEPLOYMENT_PROFILE","profile_missing");
  expected.put("MEDICURIA_CELL_ID","cell_id_missing");
  expected.put("MEDICURIA_CELL_TENANT_ID","tenant_id_missing");
  expected.put("MEDICURIA_CLINICAL_BIND","bind_missing");
  expected.put("MEDICURIA_CLINICAL_PORT","port_missing");
  expected.put("MEDICURIA_CLINICAL_DB_URL","clinical_database_missing");
  expected.put("MEDICURIA_CLINICAL_DB_USER","clinical_database_missing");
  expected.put("MEDICURIA_CLINICAL_DB_PASSWORD","clinical_database_missing");
  expected.put("MEDICURIA_ROSTER_DB_URL","roster_database_missing");
  expected.put("MEDICURIA_ROSTER_DB_USER","roster_database_missing");
  expected.put("MEDICURIA_ROSTER_DB_PASSWORD","roster_database_missing");
  expected.put("MEDICURIA_OIDC_ISSUER","oidc_issuer_missing");
  expected.put("MEDICURIA_OIDC_AUDIENCE","oidc_audience_missing");
  expected.put("MEDICURIA_OIDC_JWKS_URI","oidc_jwks_uri_missing");
  expected.put("MEDICURIA_OIDC_JWKS_PINS","oidc_pins_missing");
  expected.put("MEDICURIA_OIDC_MAX_LOGIN_AGE_SECONDS","oidc_max_login_age_missing");
  expected.put("MEDICURIA_KMS_PROVIDER","kms_provider_missing");
  expected.put("MEDICURIA_KMS_LONGITUDINAL_KEY_ID","kms_longitudinal_key_missing");
  expected.put("MEDICURIA_KMS_TRIAGE_KEY_ID","kms_triage_key_missing");
  expected.put("MEDICURIA_KMS_FINGERPRINT_KEY_ID","kms_fingerprint_key_missing");
  expected.put("MEDICURIA_KMS_QUARANTINE_KEY_ID","kms_quarantine_key_missing");
  expected.forEach((k,code)->{
   assertEquals(code,refusal(e->e.remove(k)),k+" removed");
   assertEquals(code,refusal(e->e.put(k,"   ")),k+" blank");
  });
 }
 @Test void badValuesRefuse(){
  for(String v:List.of("prod","PRODUCTION","test"))assertEquals("profile_invalid",refusal(e->e.put("MEDICURIA_DEPLOYMENT_PROFILE",v)));
  assertEquals("cell_id_invalid",refusal(e->e.put("MEDICURIA_CELL_ID","not-a-uuid")));
  for(String v:List.of("0.0.0.0","::","[::]"))assertEquals("bind_wildcard_refused",refusal(e->e.put("MEDICURIA_CLINICAL_BIND",v)));
  for(String v:List.of("0","70000","abc"))assertEquals("port_invalid",refusal(e->e.put("MEDICURIA_CLINICAL_PORT",v)));
  assertEquals("clinical_database_url_invalid",refusal(e->e.put("MEDICURIA_CLINICAL_DB_URL","jdbc:mysql://x/y")));
  assertEquals("clinical_database_role_unrestricted",refusal(e->e.put("MEDICURIA_CLINICAL_DB_USER","postgres")));
  assertEquals("oidc_pins_invalid",refusal(e->e.put("MEDICURIA_OIDC_JWKS_PINS","key-00001=short")));
  assertEquals("oidc_pins_invalid",refusal(e->e.put("MEDICURIA_OIDC_JWKS_PINS","key-00001="+THUMB+",key-00001="+THUMB)));
  for(String v:List.of("0","-1","abc","1.5","3600s","0300","1234567890"))assertEquals("oidc_max_login_age_invalid",refusal(e->e.put("MEDICURIA_OIDC_MAX_LOGIN_AGE_SECONDS",v)),v);
  assertEquals("note_signing_codes_invalid",refusal(e->e.put("MEDICURIA_NOTE_SIGNING_CODES","note.sign=lowercase")));
 }
 @Test void issuerAndJwksAreOriginBound(){
  for(String v:List.of("http://idp.synthetic.invalid/realm","https://idp.synthetic.invalid/realm/","https://user@idp.synthetic.invalid/realm","https://idp.synthetic.invalid/realm?x=1"))
   assertEquals("oidc_issuer_invalid",refusal(e->e.put("MEDICURIA_OIDC_ISSUER",v)),v);
  for(String v:List.of("http://idp.synthetic.invalid/realm/certs","https://other.synthetic.invalid/realm/certs","https://idp.synthetic.invalid/elsewhere/certs",
    "https://idp.synthetic.invalid/realm/certs?x=1","https://idp.synthetic.invalid/realm/keys","https://idp.synthetic.invalid/realm/../certs"))
   assertEquals("oidc_jwks_uri_invalid",refusal(e->e.put("MEDICURIA_OIDC_JWKS_URI",v)),v);
 }
 @Test void theProductionProfileAddsTlsAndIssuerRules(){
  Consumer<Map<String,String>> prod=e->e.put("MEDICURIA_DEPLOYMENT_PROFILE","production");
  assertEquals("clinical_database_tls_required",refusal(prod));
  Consumer<Map<String,String>> tls=prod.andThen(e->{
   e.put("MEDICURIA_CLINICAL_DB_URL","jdbc:postgresql://db.synthetic.invalid/clinical?sslmode=verify-full");
   e.put("MEDICURIA_ROSTER_DB_URL","jdbc:postgresql://db.synthetic.invalid/identity?sslmode=verify-full");
  });
  assertTrue(ProductionConfig.fromEnvironment(apply(tls)).production());
  assertEquals("roster_database_tls_required",refusal(prod.andThen(e->e.put("MEDICURIA_CLINICAL_DB_URL","jdbc:postgresql://db.synthetic.invalid/clinical?sslmode=verify-full"))));
  assertEquals("oidc_issuer_invalid",refusal(tls.andThen(e->{e.put("MEDICURIA_OIDC_ISSUER","https://idp.synthetic.invalid:8443/realm");e.put("MEDICURIA_OIDC_JWKS_URI","https://idp.synthetic.invalid:8443/realm/certs");})));
 }
 private static Map<String,String> apply(Consumer<Map<String,String>> f){var e=good();f.accept(e);return e;}

 private static final String KEY=Base64.getEncoder().encodeToString(new byte[]{1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32});
 private static String kmsRefusal(Map<String,String> env){
  return assertThrows(ProductionStartupRefused.class,()->new NonProductionFileKmsProvider.Factory().create(env)).code();
 }
 @Test void theFileKeyAdapterNeedsItsAcknowledgementAndOneWellFormedSource(){
  String ack=NonProductionFileKmsProvider.ACK_VARIABLE,phrase=NonProductionFileKmsProvider.ACK_PHRASE;
  assertEquals("nonprod_kms_acknowledgement_missing",kmsRefusal(Map.of("MEDICURIA_NONPROD_KMS_KEYS","nonprod-a="+KEY)));
  assertEquals("nonprod_kms_source_must_be_exactly_one",kmsRefusal(Map.of(ack,phrase)));
  assertEquals("nonprod_kms_source_must_be_exactly_one",kmsRefusal(Map.of(ack,phrase,"MEDICURIA_NONPROD_KMS_KEYS","nonprod-a="+KEY,"MEDICURIA_NONPROD_KMS_KEYS_FILE","x")));
  assertEquals("nonprod_kms_key_id_invalid",kmsRefusal(Map.of(ack,phrase,"MEDICURIA_NONPROD_KMS_KEYS","prod-a="+KEY)),"a key id must announce itself as non-production");
  assertEquals("nonprod_kms_key_invalid",kmsRefusal(Map.of(ack,phrase,"MEDICURIA_NONPROD_KMS_KEYS","nonprod-a="+Base64.getEncoder().encodeToString(new byte[32]))),"an all-zero key is refused");
  assertEquals("nonprod_kms_key_duplicate",kmsRefusal(Map.of(ack,phrase,"MEDICURIA_NONPROD_KMS_KEYS","nonprod-a="+KEY+";nonprod-a="+KEY)));
  var kms=new NonProductionFileKmsProvider.Factory().create(Map.of(ack,phrase,"MEDICURIA_NONPROD_KMS_KEYS","nonprod-a="+KEY));
  assertFalse(kms.productionGrade());
  assertEquals(32,kms.resolve("nonprod-a").getEncoded().length);
  assertThrows(SecurityException.class,()->kms.resolve("nonprod-other"));
 }
 @Test void theResolverRefusesKeysOutsideItsAllowList(){
  var kms=new NonProductionFileKmsProvider.Factory().create(Map.of(NonProductionFileKmsProvider.ACK_VARIABLE,NonProductionFileKmsProvider.ACK_PHRASE,"MEDICURIA_NONPROD_KMS_KEYS","nonprod-a="+KEY+";nonprod-b="+KEY));
  var resolver=new KmsKeyResolver(kms,"nonprod-a",Set.of());
  assertThrows(SecurityException.class,()->resolver.resolve("nonprod-b"),"present in the store but not allowed for this purpose");
  assertThrows(SecurityException.class,()->new KmsKeyResolver(kms,"nonprod-missing",Set.of()));
 }
 @Test void theProductionProfileRefusesTheFileKeyAdapterBeforeTouchingAnything(){
  var e=apply(((Consumer<Map<String,String>>)x->x.put("MEDICURIA_DEPLOYMENT_PROFILE","production")).andThen(x->{
   x.put("MEDICURIA_CLINICAL_DB_URL","jdbc:postgresql://db.synthetic.invalid/clinical?sslmode=verify-full");
   x.put("MEDICURIA_ROSTER_DB_URL","jdbc:postgresql://db.synthetic.invalid/identity?sslmode=verify-full");
   x.put(NonProductionFileKmsProvider.ACK_VARIABLE,NonProductionFileKmsProvider.ACK_PHRASE);
   x.put("MEDICURIA_NONPROD_KMS_KEYS","nonprod-long="+KEY+";nonprod-triage="+KEY+";nonprod-fp="+KEY+";nonprod-q="+KEY);
  }));
  DataSource noDb=(DataSource)java.lang.reflect.Proxy.newProxyInstance(DataSource.class.getClassLoader(),new Class<?>[]{DataSource.class},(p,m,a)->{throw new AssertionError("database must not be touched");});
  var r=assertThrows(ProductionStartupRefused.class,()->ProductionCompositionRoot.assemble(ProductionConfig.fromEnvironment(e),ProductionPorts.discover(),noDb,noDb,u->{throw new AssertionError("jwks must not be fetched");},Clock.systemUTC()));
  assertEquals("kms_provider_not_production_grade",r.code());
 }
 @Test void aNamedProviderThatCannotBeLoadedRefuses(){
  var e=good();e.put("MEDICURIA_KMS_PROVIDER","hsm-not-installed");
  DataSource noDb=(DataSource)java.lang.reflect.Proxy.newProxyInstance(DataSource.class.getClassLoader(),new Class<?>[]{DataSource.class},(p,m,a)->{throw new AssertionError();});
  assertEquals("kms_provider_unavailable",assertThrows(ProductionStartupRefused.class,()->ProductionCompositionRoot.assemble(ProductionConfig.fromEnvironment(e),ProductionPorts.discover(),noDb,noDb,u->new byte[0],Clock.systemUTC())).code());
 }
 @Test void noProductionClassDependsOnTheSyntheticPackage()throws Exception{
  try(var files=java.nio.file.Files.list(java.nio.file.Path.of("src/main/java/org/medicuria/production"))){
   for(var f:files.toList())assertFalse(java.nio.file.Files.readString(f).contains("org.medicuria.testdeployment.")||java.nio.file.Files.readString(f).contains("import org.medicuria.testdeployment"),f.toString());
  }
 }
}
