package org.medicuria.operations.mortuary;

import java.net.URI;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import tools.jackson.databind.json.JsonMapper;

/**
 * Wiring only. medicuria.ops.mortuary.patient-gate.mode (environment spelling MEDICURIA_OPS_MORTUARY_PATIENT_GATE_MODE):
 *   (unset or "deny")      every release-critical transition is refused (default, fail closed)
 *   "m01-http"             requires patient-gate.base-uri and patient-gate.token (server-side credential, e.g. from the environment)
 *   "synthetic-unlinked"   NO M01 check. Refuses to start unless the same synthetic-deployment switches used by the M04 synthetic root all hold:
 *                          MEDICURIA_TEST_DEPLOYMENT=true, MEDICURIA_SYNTHETIC_DATA_ACK=&lt;phrase&gt;, MEDICURIA_PROFILE=test-deployment, no production
 *                          marker in any profile variable, and a JDBC database name that contains "synthetic" or "test" and no prod/live/postgres.
 * Any other value fails startup rather than silently degrading.
 */
@Configuration(proxyBeanMethods=false)
public class MortuaryConfig {
 public static final String ACK_PHRASE="I-ACKNOWLEDGE-SYNTHETIC-DATA-ONLY-NO-REAL-PATIENTS";
 private static final Pattern PRODUCTION_MARKER=Pattern.compile("(?i)(^|[^a-z])(prod|production|live|preprod)([^a-z]|$)");
 private static final Pattern JDBC=Pattern.compile("^jdbc:postgresql://([A-Za-z0-9.\\-\\[\\]:]+)(?::([0-9]{1,5}))?/([A-Za-z0-9_\\-]+)(?:\\?.*)?$");
 private static final List<String> PROFILE_VARS=List.of("MEDICURIA_PROFILE","SPRING_PROFILES_ACTIVE","MEDICURIA_ENVIRONMENT","APP_ENV","NODE_ENV","DEPLOYMENT_ENVIRONMENT");

 /** Throws IllegalStateException("synthetic_mode_refused:&lt;code&gt;") unless every switch holds. */
 static void requireSyntheticDeployment(Environment env,String jdbcUrl){
  for(String k:PROFILE_VARS){
   String v=env.getProperty(k);
   if(v!=null&&PRODUCTION_MARKER.matcher(v).find())throw refused("production_profile_refused");
  }
  if(!"true".equals(strip(env.getProperty("MEDICURIA_TEST_DEPLOYMENT"))))throw refused("test_deployment_flag_missing");
  if(!ACK_PHRASE.equals(strip(env.getProperty("MEDICURIA_SYNTHETIC_DATA_ACK"))))throw refused("synthetic_data_acknowledgement_missing");
  if(!"test-deployment".equals(strip(env.getProperty("MEDICURIA_PROFILE"))))throw refused("profile_not_test_deployment");
  if(jdbcUrl==null)throw refused("database_missing");
  Matcher m=JDBC.matcher(jdbcUrl.strip());
  if(!m.matches())throw refused("database_url_invalid");
  String db=m.group(3).toLowerCase(Locale.ROOT);
  if(!(db.contains("synthetic")||db.contains("test")))throw refused("database_not_synthetic");
  for(String bad:List.of("prod","live","postgres"))if(db.contains(bad))throw refused("database_not_synthetic");
 }
 private static String strip(String v){return v==null?null:v.strip();}
 private static IllegalStateException refused(String code){return new IllegalStateException("synthetic_mode_refused:"+code);}

 @Bean PatientIdentityGate mortuaryPatientIdentityGate(
  @Value("${medicuria.ops.mortuary.patient-gate.mode:deny}")String mode,
  @Value("${medicuria.ops.mortuary.patient-gate.base-uri:}")String baseUri,
  @Value("${medicuria.ops.mortuary.patient-gate.token:}")String token,
  @Value("${medicuria.ops.mortuary.patient-gate.timeout-seconds:3}")int timeoutSeconds,JsonMapper json,Environment env){
  return switch(mode){
   case "deny"->PatientIdentityGate.notConfigured();
   case "synthetic-unlinked"->{
    requireSyntheticDeployment(env,env.getProperty("spring.datasource.url",env.getProperty("MEDICURIA_OPS_JDBC_URL")));
    yield PatientIdentityGate.syntheticUnlinked();
   }
   case "m01-http"->{
    if(baseUri.isBlank()||token.isBlank())throw new IllegalStateException("mortuary_patient_gate_incomplete");
    yield new M01HttpPatientIdentityGate(URI.create(baseUri),()->token,Duration.ofSeconds(timeoutSeconds),json);
   }
   default->throw new IllegalStateException("mortuary_patient_gate_mode_invalid");
  };
 }
 /** Clinical death confirmations (V518) for the drawn release register (V940): deny (default), synthetic-unlinked (test deployments only) or clinical-http. */
 @Bean DeathConfirmationGate mortuaryDeathConfirmationGate(
  @Value("${medicuria.ops.mortuary.death-gate.mode:deny}")String mode,
  @Value("${medicuria.ops.mortuary.death-gate.base-uri:}")String baseUri,
  @Value("${medicuria.ops.mortuary.death-gate.token:}")String token,
  @Value("${medicuria.ops.mortuary.death-gate.timeout-seconds:3}")int timeoutSeconds,JsonMapper json,Environment env){
  return switch(mode){
   case "deny"->DeathConfirmationGate.notConfigured();
   case "synthetic-unlinked"->{
    requireSyntheticDeployment(env,env.getProperty("spring.datasource.url",env.getProperty("MEDICURIA_OPS_JDBC_URL")));
    yield DeathConfirmationGate.syntheticUnlinked();
   }
   case "clinical-http"->{
    if(baseUri.isBlank()||token.isBlank())throw new IllegalStateException("mortuary_death_gate_incomplete");
    yield new ClinicalHttpDeathConfirmationGate(URI.create(baseUri),()->token,Duration.ofSeconds(timeoutSeconds),json);
   }
   default->throw new IllegalStateException("mortuary_death_gate_mode_invalid");
  };
 }
}
