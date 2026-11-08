package org.synqoria.operations.mortuary;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;

import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.MapPropertySource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import tools.jackson.databind.json.JsonMapper;

/** Spring-level wiring of the M27 identity gate WITHOUT a database: the real MortuaryConfig and the real MortuaryStore constructor selection. */
final class MortuarySpringWiringTest {
 @Configuration(proxyBeanMethods=false)
 static class Collaborators {
  @Bean JdbcTemplate jdbc(){return mock(JdbcTemplate.class);}
  @Bean PlatformTransactionManager tx(){return mock(PlatformTransactionManager.class);}
  @Bean JsonMapper json(){return JsonMapper.builder().build();}
 }
 private static AnnotationConfigApplicationContext context(Map<String,Object> props){
  var ctx=new AnnotationConfigApplicationContext();
  var all=new java.util.HashMap<String,Object>(props);
  all.put("synqoria.ops.db-runtime-role","synqoria_operations_runtime");
  ctx.getEnvironment().getPropertySources().addFirst(new MapPropertySource("t",all));
  ctx.register(Collaborators.class,MortuaryConfig.class,MortuaryStore.class);
  ctx.refresh();
  return ctx;
 }

 @Test void withNothingConfiguredTheProductionGraphDeniesEveryReleaseStep(){
  try(var ctx=context(Map.of())){
   assertNotNull(ctx.getBean(MortuaryStore.class),"the autowired five-argument constructor is selected");
   assertEquals(PatientIdentityGate.Verdict.NOT_CONFIGURED,ctx.getBean(PatientIdentityGate.class).check(UUID.randomUUID()));
  }
 }
 @Test void syntheticModeIsOnlyEverEnabledByExplicitProperty(){
  try(var ctx=context(Map.of("synqoria.ops.mortuary.patient-gate.mode","synthetic-unlinked"))){
   assertEquals(PatientIdentityGate.Verdict.VERIFIED,ctx.getBean(PatientIdentityGate.class).check(UUID.randomUUID()));
  }
 }
 @Test void m01ModeBuildsTheHttpAdapterAndBadModesRefuseToStart(){
  try(var ctx=context(Map.of("synqoria.ops.mortuary.patient-gate.mode","m01-http","synqoria.ops.mortuary.patient-gate.base-uri","https://m01.example.org",
    "synqoria.ops.mortuary.patient-gate.token","synthetic-token"))){
   assertInstanceOf(M01HttpPatientIdentityGate.class,ctx.getBean(PatientIdentityGate.class));
  }
  assertThrows(Exception.class,()->context(Map.of("synqoria.ops.mortuary.patient-gate.mode","m01-http")).close());
  assertThrows(Exception.class,()->context(Map.of("synqoria.ops.mortuary.patient-gate.mode","allow")).close());
 }
}
