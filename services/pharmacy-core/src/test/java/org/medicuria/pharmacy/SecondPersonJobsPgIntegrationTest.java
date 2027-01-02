package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.time.Clock;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.PlatformTransactionManager;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;

/** The jobs a hospital picks as the second person of the pharmacy (V1585), on the rule for settings. PostgreSQL as the restricted runtime role; SYNTHETIC data only. */
@SpringBootTest(classes={Db.class,SecondPersonService.class,ConfigService.class,SecondPersonJobsPgIntegrationTest.Cfg.class},
 webEnvironment=SpringBootTest.WebEnvironment.NONE,properties={"medicuria.pharmacy.db-runtime-role=medicuria_pharmacy_runtime","medicuria.pharmacy.facility-zone=UTC"})
class SecondPersonJobsPgIntegrationTest {
 static final PgFixture.GateEnv ENV=new PgFixture.GateEnv();
 @Configuration(proxyBeanMethods=false)
 static class Cfg {
  @Bean Clock clock(){return Clock.systemUTC();}
  @Bean javax.sql.DataSource dataSource(){return PgFixture.runtime();}
  @Bean JdbcTemplate jdbc(javax.sql.DataSource d){return new JdbcTemplate(d);}
  @Bean PlatformTransactionManager tx(javax.sql.DataSource d){return new DataSourceTransactionManager(d);}
  @Bean tools.jackson.databind.json.JsonMapper mapper(){return tools.jackson.databind.json.JsonMapper.builder().build();}
  @Bean PharmacyModuleGate gate(){return new PharmacyModuleGate(ENV);}
 }
 @Autowired ConfigService config;@Autowired SecondPersonService people;
 static final String P="medicuria_pharmacy.";
 static final Set<String> RULES=Set.of(Perm.READ,Perm.CONFIG_PROPOSE,Perm.CONFIG_REVIEW);
 UUID cell,fac;Actor first,director,matron;
 @BeforeAll static void schema()throws Exception{assumeTrue("1".equals(System.getenv("MEDICURIA_PHARMACY_PG_TEST")));PgFixture.applySchema();}
 @BeforeEach void scope(){
  assumeTrue("1".equals(System.getenv("MEDICURIA_PHARMACY_PG_TEST")));
  ENV.values.clear();ENV.enable();cell=k();fac=k();
  first=new Actor(k(),cell,fac,RULES);director=new Actor(k(),cell,fac,RULES,null,null,Set.of("JOB_HOSPITAL_DIRECTOR"));
  matron=new Actor(k(),cell,fac,Set.of(Perm.READ),null,null,Set.of("JOB_MATRON"));
 }
 static UUID k(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") static Map<String,Object> map(Object o){return (Map<String,Object>)o;}
 static String refused(Runnable r){return assertThrows(Violation.class,r::run).code();}
 static JdbcTemplate admin(){return new JdbcTemplate(PgFixture.admin());}
 UUID propose(Actor a,String key,Map<String,Object> b){Reply r=config.propose(a,k(),"DISPENSING",new ConfigService.Propose(key,b,"synthetic test citation"));return UUID.fromString(map(r.body()).get("configId").toString());}
 static ConfigService.Review yes(){return new ConfigService.Review(true,null);}

 @Test void aPickedJobDecidesAndTheDatabaseStampsIt(){
  UUID before=propose(first,CounterSaleService.ON,Map.of("required",false));
  assertEquals("permission_denied",refused(()->config.review(matron,k(),before,yes())),"without a pick: whoever holds the approving right");
  config.review(director,k(),before,yes());
  assertNull(admin().queryForMap("SELECT second_person_jobs FROM "+P+"governed_config_versions WHERE config_id=?",before).get("second_person_jobs"));

  UUID pick=propose(first,SecondPersonService.JOBS_KEY+"SETTINGS",Map.of("codes",List.of("JOB_MATRON")));
  config.review(director,k(),pick,yes());
  UUID next=propose(first,CounterSaleService.ON,Map.of("required",true));
  assertEquals("job_not_picked",refused(()->config.review(director,k(),next,yes())),"the right alone is no longer enough");
  // The database refuses it by itself: this connection names no picked job.
  assertThrows(DataAccessException.class,()->admin().update("UPDATE "+P+"governed_config_versions SET status='REJECTED',review_note='by hand',reviewed_by=?,reviewed_at=now() WHERE config_id=?",director.id(),next));
  config.review(matron,k(),next,yes());
  var row=admin().queryForMap("SELECT second_person_jobs,second_person_job FROM "+P+"governed_config_versions WHERE config_id=?",next);
  assertEquals("JOB_MATRON",row.get("second_person_jobs"));assertEquals("JOB_MATRON",row.get("second_person_job"));
  assertEquals("permission_denied",refused(()->propose(matron,CounterSaleService.ON,Map.of("required",false))),"the job gives the decision and nothing else");
  assertEquals(List.of("JOB_MATRON"),map(people.read(matron).get("settings")).get("jobs"));
  assertEquals(Boolean.TRUE,map(people.read(matron).get("settings")).get("jobHeld"));

  // A person in a picked job never decides their own request.
  Actor both=new Actor(k(),cell,fac,RULES,null,null,Set.of("JOB_MATRON"));
  UUID own=propose(both,CounterSaleService.ON,Map.of("required",false));
  assertEquals("reviewer_must_be_independent",refused(()->config.review(both,k(),own,yes())));
  // The pick itself can always be put right by the right to review rules.
  UUID repaired=propose(first,SecondPersonService.JOBS_KEY+"SETTINGS",Map.of("codes",List.of("JOB_HOSPITAL_DIRECTOR")));
  assertEquals("permission_denied",refused(()->config.review(matron,k(),repaired,yes())));
  config.review(director,k(),repaired,yes());
  // Back to everyone who holds the right: the empty pick.
  config.review(director,k(),propose(first,SecondPersonService.JOBS_KEY+"SETTINGS",Map.of("codes",List.of())),yes());
  assertEquals(List.of(),map(people.read(director).get("settings")).get("jobs"));
  UUID free=propose(first,CounterSaleService.ON,Map.of("required",true));
  config.review(new Actor(k(),cell,fac,RULES),k(),free,yes());
  assertNull(admin().queryForMap("SELECT second_person_jobs FROM "+P+"governed_config_versions WHERE config_id=?",free).get("second_person_jobs"));
  assertEquals("invalid_configuration",refused(()->propose(first,SecondPersonService.JOBS_KEY+"STOCK",Map.of("codes",List.of("PHARMACIST")))));
  assertEquals("invalid_code",refused(()->propose(first,SecondPersonService.JOBS_KEY+"OTHER",Map.of("codes",List.of("JOB_MATRON")))));
 }

 @Test void theJobsAreReadFromTheClaim(){
  assertNull(Jobs.of(null));assertNull(Jobs.of(List.of()));
  assertEquals(Set.of("JOB_MATRON"),Jobs.of(List.of("JOB_MATRON","matron",7)));
  assertTrue(new Actor(k(),cell,fac,Set.of(Perm.DISPENSE)).jobCodes().contains(Jobs.PHARMACY_TECHNICIAN),"without the claim: as the rights tell");
 }
}
