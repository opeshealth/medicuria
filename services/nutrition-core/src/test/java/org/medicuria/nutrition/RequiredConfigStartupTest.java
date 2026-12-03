package org.medicuria.nutrition;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.PlatformTransactionManager;
import tools.jackson.databind.json.JsonMapper;

/**
 * Issue #306 / #338: the service must REFUSE TO START unless the clinically governed meal window and allergy freshness limit are supplied by
 * deployment configuration. The shipped application.yml is loaded unchanged; the values used here (120 minutes, 24 hours) are SYNTHETIC TEST-ONLY
 * values for exercising the check. They are not defaults, not recommendations and not clinically approved. No database is contacted.
 */
class RequiredConfigStartupTest {
 static final String MEAL="MEDICURIA_NUTRITION_MEAL_WINDOW_MINUTES",ALLERGY="MEDICURIA_NUTRITION_ALLERGY_MAX_AGE_HOURS";

 @Configuration(proxyBeanMethods=false)
 static class Minimal {
  /** Never connected: no statement is executed, so no database is needed to prove startup refusal. */
  @Bean javax.sql.DataSource dataSource(){return new org.springframework.jdbc.datasource.DriverManagerDataSource("jdbc:postgresql://127.0.0.1:1/none","x","x");}
  @Bean JdbcTemplate jdbc(javax.sql.DataSource d){return new JdbcTemplate(d);}
  @Bean JsonMapper json(){return JsonMapper.builder().build();}
  @Bean PlatformTransactionManager tx(javax.sql.DataSource d){return new DataSourceTransactionManager(d);}
  @Bean Clock clock(){return Clock.systemUTC();}
  @Bean Db db(JdbcTemplate j,JsonMapper m,PlatformTransactionManager t,Clock c,
    @org.springframework.beans.factory.annotation.Value("${medicuria.nutrition.db-runtime-role}")String role,
    @org.springframework.beans.factory.annotation.Value("${medicuria.nutrition.allergy-max-age-hours}")long a,
    @org.springframework.beans.factory.annotation.Value("${medicuria.nutrition.meal-window-minutes}")long w,
    @org.springframework.beans.factory.annotation.Value("${medicuria.nutrition.facility-zone:UTC}")String z){return new Db(j,m,t,c,role,a,w,z);}
 }

 static ApplicationContextRunner runner(String... props){
  return new ApplicationContextRunner().withInitializer(new ConfigDataApplicationContextInitializer())
   .withUserConfiguration(Minimal.class).withPropertyValues(props);
 }
 static String rootMessage(Throwable t){
  StringBuilder sb=new StringBuilder();
  for(Throwable c=t;c!=null;c=c.getCause())sb.append(c.getMessage()).append(" | ");
  return sb.toString();
 }

 @Test void startsWhenBothValuesAreSuppliedAndCarriesThemExactly(){
  runner(MEAL+"=120",ALLERGY+"=24").run(ctx->{
   assertNull(ctx.getStartupFailure());
   Db db=ctx.getBean(Db.class);
   assertEquals(Duration.ofMinutes(120),db.mealWindow);
   assertEquals(Duration.ofHours(24),db.maxAllergyAge);
  });
 }

 @Test void missingMealWindowRefusesToStartAndNamesTheVariable(){
  runner(ALLERGY+"=24").run(ctx->{
   assertNotNull(ctx.getStartupFailure());
   assertTrue(rootMessage(ctx.getStartupFailure()).contains(MEAL),rootMessage(ctx.getStartupFailure()));
  });
 }

 @Test void missingAllergyFreshnessRefusesToStartAndNamesTheVariable(){
  runner(MEAL+"=120").run(ctx->{
   assertNotNull(ctx.getStartupFailure());
   assertTrue(rootMessage(ctx.getStartupFailure()).contains(ALLERGY),rootMessage(ctx.getStartupFailure()));
  });
 }

 @Test void bothMissingRefusesToStart(){
  runner().run(ctx->assertNotNull(ctx.getStartupFailure()));
 }

 @Test void blankOrNonNumericValuesRefuseToStart(){
  for(String bad:new String[]{"","  ","abc","1.5","-"}){
   runner(MEAL+"="+bad,ALLERGY+"=24").run(ctx->assertNotNull(ctx.getStartupFailure(),"meal window '"+bad+"'"));
   runner(MEAL+"=120",ALLERGY+"="+bad).run(ctx->assertNotNull(ctx.getStartupFailure(),"allergy limit '"+bad+"'"));
  }
 }

 @Test void outOfRangeValuesRefuseToStartAtTheSanityBounds(){
  for(String w:new String[]{"0","-5","14","721","100000"})
   runner(MEAL+"="+w,ALLERGY+"=24").run(ctx->{
    assertNotNull(ctx.getStartupFailure(),"meal window "+w);
    assertTrue(rootMessage(ctx.getStartupFailure()).contains("meal_window_out_of_range"));
   });
  for(String h:new String[]{"0","-1","73","1000"})
   runner(MEAL+"=120",ALLERGY+"="+h).run(ctx->{
    assertNotNull(ctx.getStartupFailure(),"allergy limit "+h);
    assertTrue(rootMessage(ctx.getStartupFailure()).contains("allergy_max_age_out_of_range"));
   });
  // The bounds are sanity limits only: the inclusive edges start.
  for(String[] ok:new String[][]{{"15","1"},{"720","72"}})
   runner(MEAL+"="+ok[0],ALLERGY+"="+ok[1]).run(ctx->assertNull(ctx.getStartupFailure()));
 }

 @Test void shippedConfigurationDeclaresBothAsRequiredWithNoDefault() throws Exception{
  String yml=new String(getClass().getResourceAsStream("/application.yml").readAllBytes(),StandardCharsets.UTF_8);
  for(String name:new String[]{MEAL,ALLERGY}){
   var m=Pattern.compile("\\$\\{"+name+"([^}]*)\\}").matcher(yml);
   assertTrue(m.find(),name+" must be referenced by application.yml");
   assertEquals("",m.group(1),name+" must have no ':default' fallback");
  }
 }

 @Test void theRuntimeRoleCannotBeConfiguredToAPrivilegedPrincipal(){
  runner(MEAL+"=120",ALLERGY+"=24","medicuria.nutrition.db-runtime-role=postgres").run(ctx->{
   assertNotNull(ctx.getStartupFailure());
   assertTrue(rootMessage(ctx.getStartupFailure()).contains("nutrition_db_role_must_be_least_privileged"));
  });
 }
}
