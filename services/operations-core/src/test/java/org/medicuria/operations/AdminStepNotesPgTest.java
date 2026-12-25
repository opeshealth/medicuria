package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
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

/**
 * A step that is only a note may be written as often as it happens; every other step still starts from the state recorded here. Real PostgreSQL through
 * the restricted runtime role (when MEDICURIA_OPS_PG_TEST=1); test values only.
 */
final class AdminStepNotesPgTest {
 private final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID();
 private final DataSource ds=new DriverManagerDataSource(String.valueOf(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL")),
  System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private final AdminStepStore steps=new AdminStepStore(new JdbcTemplate(ds),new DataSourceTransactionManager(ds),JsonMapper.builder().build(),"medicuria_operations_runtime");
 private final OperationWorkflow.Actor admin=new OperationWorkflow.Actor(UUID.randomUUID(),cell,fac,Set.of("m31:read","m31:amend","m31:retire"));
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private AdminStepStore.StepView step(String register,String ref,String step,String state,String reason){
  return steps.record(admin,register,ref,new AdminStepStore.NewStep(UUID.randomUUID(),step,state,Map.of("did","New cable","ev","File 7","to","2.1"),reason,null));
 }
 private static void refused(Runnable r){assertEquals("invalid_transition",assertThrows(WorkflowViolation.class,r::run).getMessage());}

 @Test void everyNoteIsAStepOfTheDrawingAndNeverADecision(){
  for(String key:AdminStepStore.NOTES){
   String[] k=key.split("\\.");
   var s=Objects.requireNonNull(AdminStepStore.CATALOGUE.getOrDefault(k[0],Map.of()).get(k[1]),key);
   assertFalse(s.create()||s.approval()||s.second()||s.notSelf(),key);
  }
 }
 @Test void aDeviceIsRepairedTwiceButARepeatedCommandWritesOneStep(){
  ready();
  step("devices","D1","fix","FAILED",null);
  var again=new AdminStepStore.NewStep(UUID.randomUUID(),"fix","FAILED",Map.of("did","New battery"),null,null);
  assertFalse(steps.record(admin,"devices","D1",again).replayed());
  assertTrue(steps.record(admin,"devices","D1",again).replayed());
  assertEquals(2,steps.steps(admin,"devices").size());
  refused(()->step("devices","D1","fix","ACTIVE",null));
 }
 @Test void aDecisionKeptHereIsNotRepeatedAndANoteDoesNotUndoIt(){
  ready();
  step("fleet","S1","move","ACTIVE","Move to the new release");
  refused(()->step("fleet","S1","move","ACTIVE","Move to the new release"));
  step("fleet","S1","qual","ACTIVE",null);
  assertEquals("HELD",step("fleet","S1","done","HELD",null).fromState(),"still on hold after the note");
 }
 @Test void aReviewSaysWhoseAccessItIs(){
  ready();
  String who=UUID.randomUUID().toString();
  var unnamed=new AdminStepStore.NewStep(UUID.randomUUID(),"keep","OPEN",Map.of(),"Still needed",null);
  assertEquals("invalid_admin_record",assertThrows(WorkflowViolation.class,()->steps.record(admin,"reviews",who,unnamed)).getMessage());
  var named=new AdminStepStore.NewStep(UUID.randomUUID(),"keep","OPEN",Map.of(),"Still needed",UUID.fromString(who));
  assertEquals("DONE",steps.record(admin,"reviews",who,named).toState());
 }
 @Test void aRecordStartedHereHasOnlyTheStateOfItsSteps(){
  ready();
  step("enrolments","E1","start",null,null);
  step("enrolments","E1","send","DRAFT",null);
  refused(()->step("enrolments","E1","send","DRAFT",null));
 }
}
