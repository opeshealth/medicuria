package org.medicuria.operations.blood;

import static org.junit.jupiter.api.Assertions.*;

import java.math.BigDecimal;
import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/** V621 blood donors on real PostgreSQL with the restricted NOBYPASSRLS runtime role and FORCE RLS. All donors are SYNTHETIC. */
final class BloodDonorPgTest {
 private final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),tech=UUID.randomUUID();
 private static void pgOnly(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private BloodDonorStore store(){
  DataSource ds=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  return new BloodDonorStore(new JdbcTemplate(ds),new DataSourceTransactionManager(ds),JsonMapper.builder().build(),"medicuria_operations_runtime");
 }
 private OperationWorkflow.Actor as(UUID facility,String...p){return new OperationWorkflow.Actor(tech,cell,facility,Set.of(p));}
 private BloodDonorStore.NewDonor donor(UUID cmd,String sex,int age,String hb){
  return new BloodDonorStore.NewDonor(cmd,"Synthetic Donor","MALE".equals(sex)?"MALE":"FEMALE",age,"+237 600000000","No recent illness; no travel",new BigDecimal(hb),null);
 }
 private String code(Runnable r){try{r.run();return "NO_ERROR";}catch(WorkflowViolation v){return v.getMessage();}}

 @Test void donorIsRegisteredOnceCheckedAgainstTheLimitsCollectedAndAudited(){
  pgOnly();var s=store();var w=as(fac,"m15:intake","m15:read");
  UUID cmd=UUID.randomUUID();
  var d=s.register(w,donor(cmd,"MALE",30,"14.2"));
  assertEquals("REGISTERED",d.status());assertTrue(d.donorRef().startsWith("DON-"));
  assertEquals(d.donorId(),s.register(w,donor(cmd,"MALE",30,"14.2")).donorId(),"retry makes no duplicate");
  var e=s.step(w,d.donorId(),new BloodDonorStore.Step(UUID.randomUUID(),1,"ELIGIBLE",null,null));
  assertEquals("ELIGIBLE",e.status());assertEquals(18,e.minAgeYears());assertEquals(0,new BigDecimal("13.0").compareTo(e.minHaemoglobinGdl()));
  assertEquals("stale_version",code(()->s.step(w,d.donorId(),new BloodDonorStore.Step(UUID.randomUUID(),1,"COLLECT","BAG-1",null))));
  assertEquals("invalid_blood_donor",code(()->s.step(w,d.donorId(),new BloodDonorStore.Step(UUID.randomUUID(),2,"COLLECT",null,null))));
  var c=s.step(w,d.donorId(),new BloodDonorStore.Step(UUID.randomUUID(),2,"COLLECT","BAG-"+cmd.toString().substring(0,6),null));
  assertEquals("COLLECTED",c.status());
  assertEquals(3,admin().queryForObject("SELECT count(*) FROM medicuria_operations.blood_donor_events WHERE donor_id=?",Integer.class,d.donorId()));
  String payload=admin().queryForObject("SELECT string_agg(payload::text,' ') FROM medicuria_operations.blood_donor_outbox o JOIN medicuria_operations.blood_donor_events e USING(event_id) WHERE e.donor_id=?",String.class,d.donorId());
  assertFalse(payload.contains("Synthetic")||payload.contains("600000000"),"no name or telephone in the outbox");
  assertEquals("invalid_state_transition",code(()->s.step(w,d.donorId(),new BloodDonorStore.Step(UUID.randomUUID(),3,"DEFER",null,"late"))));
 }

 @Test void lowHaemoglobinOrAgeIsRefusedAndDeferralNeedsAReason(){
  pgOnly();var s=store();var w=as(fac,"m15:intake","m15:read");
  var low=s.register(w,donor(UUID.randomUUID(),"FEMALE",25,"11.4"));
  assertEquals("donor_not_eligible",code(()->s.step(w,low.donorId(),new BloodDonorStore.Step(UUID.randomUUID(),1,"ELIGIBLE",null,null))));
  var old=s.register(w,donor(UUID.randomUUID(),"MALE",70,"15.0"));
  assertEquals("donor_not_eligible",code(()->s.step(w,old.donorId(),new BloodDonorStore.Step(UUID.randomUUID(),1,"ELIGIBLE",null,null))));
  assertEquals("invalid_blood_donor",code(()->s.step(w,low.donorId(),new BloodDonorStore.Step(UUID.randomUUID(),1,"DEFER",null,""))));
  assertEquals("DEFERRED",s.step(w,low.donorId(),new BloodDonorStore.Step(UUID.randomUUID(),1,"DEFER",null,"Haemoglobin below the limit")).status());
  // The database refuses an eligible row outside the stamped limits, even from the owner role.
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.blood_donors SET status='ELIGIBLE',version=version+1,min_age_years=18,max_age_years=65,min_haemoglobin_g_dl=13.0 WHERE donor_id=?",old.donorId()));
  assertThrows(Exception.class,()->admin().update("DELETE FROM medicuria_operations.blood_donors WHERE donor_id=?",old.donorId()));
 }

 @Test void wrongPermissionAndOtherFacilityAreRefused(){
  pgOnly();var s=store();var w=as(fac,"m15:intake","m15:read");
  var d=s.register(w,donor(UUID.randomUUID(),"MALE",40,"14.0"));
  assertEquals("capability_denied",code(()->s.register(as(fac,"m15:read"),donor(UUID.randomUUID(),"MALE",40,"14.0"))));
  assertTrue(s.list(as(UUID.randomUUID(),"m15:read"),null,50).isEmpty());
  assertEquals("not_found",code(()->s.step(as(UUID.randomUUID(),"m15:intake"),d.donorId(),new BloodDonorStore.Step(UUID.randomUUID(),1,"ELIGIBLE",null,null))));
 }
 @Test void correctDetailsIsAppendOnlyWithAReasonAndReplaysOnRetry(){
  pgOnly();var s=store();var w=as(fac,"m15:intake","m15:read");
  var d=s.register(w,donor(UUID.randomUUID(),"FEMALE",30,"11.5"));
  UUID cmd=UUID.randomUUID();
  var fix=new BloodDonorStore.Correction(cmd,1,null,null,null,null,new java.math.BigDecimal("12.5"),null,"Typed 11.5, meter read 12.5");
  assertEquals("invalid_blood_donor",code(()->s.correct(w,d.donorId(),new BloodDonorStore.Correction(UUID.randomUUID(),1,null,null,null,null,new java.math.BigDecimal("12.5"),null,""))));
  var c=s.correct(w,d.donorId(),fix);
  assertEquals(0,new java.math.BigDecimal("12.5").compareTo(c.haemoglobinGdl()));assertEquals(2,c.version());
  assertEquals(2,s.correct(w,d.donorId(),fix).version(),"retry replays, no second correction");
  assertEquals("stale_version",code(()->s.correct(w,d.donorId(),new BloodDonorStore.Correction(UUID.randomUUID(),1,"New Name",null,null,null,null,null,"spelling"))));
  assertEquals("nothing_to_correct",code(()->s.correct(w,d.donorId(),new BloodDonorStore.Correction(UUID.randomUUID(),2,null,null,"FEMALE",null,null,null,"same value"))));
  // eligibility judges the corrected haemoglobin (12.5 >= 12.0 for a female donor)
  var e=s.step(w,d.donorId(),new BloodDonorStore.Step(UUID.randomUUID(),2,"ELIGIBLE",null,null));
  assertEquals("ELIGIBLE",e.status());
  assertEquals("donor_correction_after_eligibility",code(()->s.correct(w,d.donorId(),new BloodDonorStore.Correction(UUID.randomUUID(),3,null,null,null,40,null,null,"age typo"))));
  assertEquals("Ama Corrected",s.correct(w,d.donorId(),new BloodDonorStore.Correction(UUID.randomUUID(),3,"Ama Corrected",null,null,null,null,null,"spelling")).name());
  assertEquals(2L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.blood_donor_corrections WHERE donor_id=?",Long.class,d.donorId()));
  assertEquals(2L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.blood_donor_events WHERE donor_id=? AND action='CORRECTED'",Long.class,d.donorId()));
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.blood_donor_corrections SET reason='x' WHERE donor_id=?",d.donorId()));
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.blood_donors SET version=version+1 WHERE donor_id=?",d.donorId()),"a bare version bump without a correction row is refused");
 }
}
