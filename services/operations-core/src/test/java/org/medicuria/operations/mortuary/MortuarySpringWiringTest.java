package org.medicuria.operations.mortuary;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.env.SystemEnvironmentPropertySource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import tools.jackson.databind.json.JsonMapper;

/** Spring-level wiring of the M27 identity gate WITHOUT a database: the real MortuaryConfig, the constructor selection and the synthetic-mode start-up guard. */
final class MortuarySpringWiringTest {
 private static final String MODE_ENV="MEDICURIA_OPS_MORTUARY_PATIENT_GATE_MODE";
 @Configuration(proxyBeanMethods=false)
 static class Collaborators {
  @Bean JdbcTemplate jdbc(){return mock(JdbcTemplate.class);}
  @Bean PlatformTransactionManager tx(){return mock(PlatformTransactionManager.class);}
  @Bean JsonMapper json(){return JsonMapper.builder().build();}
 }
 private static Map<String,Object> syntheticMarkers(){
  var m=new HashMap<String,Object>();
  m.put("MEDICURIA_TEST_DEPLOYMENT","true");m.put("MEDICURIA_SYNTHETIC_DATA_ACK",MortuaryConfig.ACK_PHRASE);m.put("MEDICURIA_PROFILE","test-deployment");
  m.put("spring.datasource.url","jdbc:postgresql://127.0.0.1:5432/m27_synthetic_db");
  return m;
 }
 private static AnnotationConfigApplicationContext context(Map<String,Object> props,boolean asOsEnvironment){
  var ctx=new AnnotationConfigApplicationContext();
  var all=new HashMap<String,Object>(props);
  all.put("medicuria.ops.db-runtime-role","medicuria_operations_runtime");
  var sources=ctx.getEnvironment().getPropertySources();
  if(asOsEnvironment)sources.addFirst(new SystemEnvironmentPropertySource("systemEnvironment",all));
  else sources.addFirst(new MapPropertySource("t",all));
  ctx.register(Collaborators.class,MortuaryConfig.class,MortuaryStore.class);
  ctx.refresh();
  return ctx;
 }
 private static AnnotationConfigApplicationContext context(Map<String,Object> props){return context(props,false);}
 private static String refusal(Map<String,Object> props){
  var e=assertThrows(Exception.class,()->context(props).close());
  Throwable t=e;while(t.getCause()!=null&&!String.valueOf(t.getMessage()).contains("synthetic_mode_refused"))t=t.getCause();
  return String.valueOf(t.getMessage());
 }

 @Test void withNothingConfiguredTheProductionGraphDeniesEveryReleaseStep(){
  try(var ctx=context(Map.of())){
   assertNotNull(ctx.getBean(MortuaryStore.class),"the autowired constructor is selected");
   assertEquals(PatientIdentityGate.Verdict.NOT_CONFIGURED,ctx.getBean(PatientIdentityGate.class).check(UUID.randomUUID()));
  }
 }
 @Test void syntheticModeStartsOnlyWithEveryMarkerPresent(){
  var props=syntheticMarkers();props.put("medicuria.ops.mortuary.patient-gate.mode","synthetic-unlinked");
  try(var ctx=context(props)){
   assertEquals(PatientIdentityGate.Verdict.VERIFIED,ctx.getBean(PatientIdentityGate.class).check(UUID.randomUUID()));
  }
 }
 @Test void syntheticModeRefusesToStartWhenAnyMarkerIsMissingOrWrong(){
  var base=syntheticMarkers();base.put("medicuria.ops.mortuary.patient-gate.mode","synthetic-unlinked");
  java.util.function.BiFunction<String,Object,Map<String,Object>> with=(k,v)->{var m=new HashMap<>(base);if(v==null)m.remove(k);else m.put(k,v);return m;};
  assertTrue(refusal(with.apply("MEDICURIA_TEST_DEPLOYMENT",null)).contains("test_deployment_flag_missing"));
  assertTrue(refusal(with.apply("MEDICURIA_TEST_DEPLOYMENT","yes")).contains("test_deployment_flag_missing"));
  assertTrue(refusal(with.apply("MEDICURIA_SYNTHETIC_DATA_ACK",null)).contains("synthetic_data_acknowledgement_missing"));
  assertTrue(refusal(with.apply("MEDICURIA_SYNTHETIC_DATA_ACK","i-acknowledge")).contains("synthetic_data_acknowledgement_missing"));
  assertTrue(refusal(with.apply("MEDICURIA_PROFILE",null)).contains("profile_not_test_deployment"));
  assertTrue(refusal(with.apply("MEDICURIA_PROFILE","staging")).contains("profile_not_test_deployment"));
  assertTrue(refusal(with.apply("SPRING_PROFILES_ACTIVE","prod")).contains("production_profile_refused"));
  assertTrue(refusal(with.apply("APP_ENV","production")).contains("production_profile_refused"));
  assertTrue(refusal(with.apply("spring.datasource.url",null)).contains("database_missing"));
  assertTrue(refusal(with.apply("spring.datasource.url","jdbc:mysql://h/x_synthetic")).contains("database_url_invalid"));
  assertTrue(refusal(with.apply("spring.datasource.url","jdbc:postgresql://h:5432/operations")).contains("database_not_synthetic"));
  assertTrue(refusal(with.apply("spring.datasource.url","jdbc:postgresql://h:5432/synthetic_prod")).contains("database_not_synthetic"));
  assertTrue(refusal(with.apply("spring.datasource.url","jdbc:postgresql://h:5432/postgres_test")).contains("database_not_synthetic"));
 }
 @Test void theEnvironmentVariableSpellingsSelectTheModeAndTheGuardReadsTheProcessMarkers(){
  // exactly as the process environment would carry them (SystemEnvironmentPropertySource maps dotted/dashed names to upper-case underscores)
  var env=syntheticMarkers();env.remove("spring.datasource.url");env.put("MEDICURIA_OPS_JDBC_URL","jdbc:postgresql://127.0.0.1:5432/m27_synthetic_db");
  env.put(MODE_ENV,"synthetic-unlinked");
  try(var ctx=context(env,true)){
   assertEquals(PatientIdentityGate.Verdict.VERIFIED,ctx.getBean(PatientIdentityGate.class).check(UUID.randomUUID()));
  }
  var noMarker=new HashMap<>(env);noMarker.remove("MEDICURIA_TEST_DEPLOYMENT");
  var e=assertThrows(Exception.class,()->context(noMarker,true).close());
  Throwable t=e;while(t.getCause()!=null)t=t.getCause();
  assertTrue(String.valueOf(t.getMessage()).contains("test_deployment_flag_missing"));
  var denyEnv=new HashMap<String,Object>();denyEnv.put(MODE_ENV,"deny");
  try(var ctx=context(denyEnv,true)){assertEquals(PatientIdentityGate.Verdict.NOT_CONFIGURED,ctx.getBean(PatientIdentityGate.class).check(UUID.randomUUID()));}
  var m01=new HashMap<String,Object>();m01.put(MODE_ENV,"m01-http");m01.put("MEDICURIA_OPS_MORTUARY_PATIENT_GATE_BASE_URI","https://m01.example.org");m01.put("MEDICURIA_OPS_MORTUARY_PATIENT_GATE_TOKEN","synthetic-token");
  try(var ctx=context(m01,true)){assertInstanceOf(M01HttpPatientIdentityGate.class,ctx.getBean(PatientIdentityGate.class));}
 }
 @Test void m01ModeBuildsTheHttpAdapterAndBadModesRefuseToStart(){
  try(var ctx=context(Map.of("medicuria.ops.mortuary.patient-gate.mode","m01-http","medicuria.ops.mortuary.patient-gate.base-uri","https://m01.example.org",
    "medicuria.ops.mortuary.patient-gate.token","synthetic-token"))){
   assertInstanceOf(M01HttpPatientIdentityGate.class,ctx.getBean(PatientIdentityGate.class));
  }
  assertThrows(Exception.class,()->context(Map.of("medicuria.ops.mortuary.patient-gate.mode","m01-http")).close());
  assertThrows(Exception.class,()->context(Map.of("medicuria.ops.mortuary.patient-gate.mode","allow")).close());
 }
}
