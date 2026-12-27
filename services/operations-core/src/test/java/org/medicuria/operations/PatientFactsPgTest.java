package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.*;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/** V1810 on real PostgreSQL, restricted runtime role, FORCE RLS: a death, its correction, a merge and its reversal. Synthetic data only. */
final class PatientFactsPgTest {
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),relay=UUID.randomUUID();
 final List<UUID> told=new ArrayList<>();
 private DataSource ds(){return new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));}
 private OperationsStore store(DataSource d){return new OperationsStore(new JdbcTemplate(d),JsonMapper.builder().build(),new DataSourceTransactionManager(d),"medicuria_operations_runtime");}
 private PatientFactsApi.Facts facts(DataSource d){return new PatientFactsApi.Facts(store(d),new JdbcTemplate(d),List.of((a,event,patient)->told.add(event)));}
 private Actor actor(UUID at,String... rights){return new Actor(relay,cell,at,Set.of(rights));}
 private static PatientFactsApi.Fact fact(UUID patient,String kind,UUID kept,long revision,UUID event){return new PatientFactsApi.Fact(patient,kind,kept,revision,event);}
 private static String code(Runnable r){return assertThrows(WorkflowViolation.class,r::run).getMessage();}
 private boolean dead(DataSource d,UUID at,UUID patient){var a=actor(at);return store(d).scoped(a,()->new JdbcTemplate(d).queryForObject("SELECT medicuria_operations.patient_is_deceased(?,?,?)",Boolean.class,cell,at,patient.toString()));}
 private Set<UUID> records(DataSource d,UUID patient){var a=actor(facility);return Set.copyOf(store(d).scoped(a,()->new JdbcTemplate(d).queryForList("SELECT unnest(medicuria_operations.patient_records(?,?,?))",UUID.class,cell,facility,patient)));}

 @Test void aDeathIsKeptOnceToldOnceAndTakenBackByItsCorrection(){
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  var d=ds();var f=facts(d);var a=actor(facility,"m37:patient_facts");UUID p=UUID.randomUUID(),event=UUID.randomUUID(),back=UUID.randomUUID();
  assertEquals("capability_denied",code(()->f.receive(actor(facility,"m37:deliver"),event.toString(),fact(p,"DECEASED",null,1,event))));
  assertEquals("invalid_request",code(()->f.receive(a,UUID.randomUUID().toString(),fact(p,"DECEASED",null,1,event))),"the key is the event");
  assertEquals("RECORDED",f.receive(a,event.toString(),fact(p,"DECEASED",null,1,event)).get("status"));
  assertEquals("DUPLICATE",f.receive(a,event.toString(),fact(p,"DECEASED",null,1,event)).get("status"),"a retry after a lost reply");
  assertEquals("idempotency_collision",code(()->f.receive(a,event.toString(),fact(p,"DEATH_CORRECTED",null,1,event))));
  assertEquals(List.of(event),told,"told once");assertTrue(dead(d,facility,p));assertFalse(dead(d,UUID.randomUUID(),p),"another facility sees nothing");
  f.receive(a,back.toString(),fact(p,"DEATH_CORRECTED",null,2,back));assertFalse(dead(d,facility,p));
  UUID late=UUID.randomUUID(),q=UUID.randomUUID(),corrected=UUID.randomUUID();
  f.receive(a,corrected.toString(),fact(q,"DEATH_CORRECTED",null,2,corrected));f.receive(a,late.toString(),fact(q,"DECEASED",null,1,late));
  assertFalse(dead(d,facility,q),"events that arrive out of order");assertEquals(1,told.size());
 }
 @Test void mergedRecordsAreFollowedThroughAChainUntilTheMergeIsUndone(){
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  var d=ds();var f=facts(d);var a=actor(facility,"m37:patient_facts");UUID one=UUID.randomUUID(),two=UUID.randomUUID(),kept=UUID.randomUUID();
  for(var x:List.of(fact(one,"MERGED",two,3,UUID.randomUUID()),fact(two,"MERGED",kept,2,UUID.randomUUID())))f.receive(a,x.sourceEventId().toString(),x);
  assertEquals(Set.of(one,two,kept),records(d,kept));
  var undo=fact(two,"UNMERGED",kept,4,UUID.randomUUID());f.receive(a,undo.sourceEventId().toString(),undo);
  assertEquals(Set.of(kept),records(d,kept));assertEquals(Set.of(one,two),records(d,two));
  assertEquals("invalid_request",code(()->f.receive(a,one.toString(),fact(kept,"MERGED",kept,1,one))));
 }
}
