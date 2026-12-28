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
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 @Test void aDeathCountsForEveryRecordOfThePersonUntilTheMergeIsUndone(){
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  var d=ds();var f=facts(d);var a=actor(facility,"m37:patient_facts");UUID old=UUID.randomUUID(),other=UUID.randomUUID(),kept=UUID.randomUUID(),stranger=UUID.randomUUID();
  for(var x:List.of(fact(old,"MERGED",kept,1,UUID.randomUUID()),fact(other,"MERGED",kept,1,UUID.randomUUID()),fact(kept,"DECEASED",null,1,UUID.randomUUID())))f.receive(a,x.sourceEventId().toString(),x);
  for(UUID p:List.of(old,other,kept))assertTrue(dead(d,facility,p),"every record of the person");assertFalse(dead(d,facility,stranger));assertEquals(1,told.size());
  var undo=fact(old,"UNMERGED",kept,2,UUID.randomUUID());f.receive(a,undo.sourceEventId().toString(),undo);
  assertFalse(dead(d,facility,old),"the merge was undone");assertTrue(dead(d,facility,other));
  var back=fact(kept,"DEATH_CORRECTED",null,2,UUID.randomUUID());f.receive(a,back.sourceEventId().toString(),back);assertFalse(dead(d,facility,other));
 }
 @Test void aMergeWithADeadRecordTellsOnceAndAMergeOfTheLivingTellsNobody(){
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  var d=ds();var f=facts(d);var a=actor(facility,"m37:patient_facts");UUID living=UUID.randomUUID(),kept=UUID.randomUUID(),third=UUID.randomUUID();
  var alive=fact(third,"MERGED",living,1,UUID.randomUUID());f.receive(a,alive.sourceEventId().toString(),alive);assertEquals(0,told.size());
  var death=fact(kept,"DECEASED",null,1,UUID.randomUUID());f.receive(a,death.sourceEventId().toString(),death);
  var merge=fact(living,"MERGED",kept,1,UUID.randomUUID());f.receive(a,merge.sourceEventId().toString(),merge);
  assertEquals("DUPLICATE",f.receive(a,merge.sourceEventId().toString(),merge).get("status"));
  assertEquals(List.of(death.sourceEventId(),merge.sourceEventId()),told);
 }
 /** A trip asked under the closed record, and nobody on shift: every dispatcher is told; once one is on shift, only that one. */
 @Test void theTripOfAMergedRecordIsToldEvenWhenNobodyIsOnShift(){
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  var d=ds();var jdbc=new JdbcTemplate(d);UUID closed=UUID.randomUUID(),kept=UUID.randomUUID(),off=UUID.randomUUID(),on=UUID.randomUUID();List<UUID> to=new ArrayList<>();
  var trips=new TransportRegisterService(store(d),jdbc,false);
  trips.create(new Actor(UUID.randomUUID(),cell,facility,Set.of("m25:read")),new TransportRegisterService.CreateRequest(UUID.randomUUID(),"trequest",Map.of("f1","Ward B","f2","Regional hospital","f3","Oxygen","f4","14:30","f5","Nurse on ward B"),closed));
  var transport=new TransportPatientDeath(jdbc,(by,module,command,staff,title,body,locale)->{to.add(staff);return UUID.randomUUID();});
  var f=new PatientFactsApi.Facts(store(d),jdbc,List.of(transport));var a=actor(facility,"m37:patient_facts");
  dispatcher(off,"now()-interval '2 days'","now()-interval '1 day'");
  for(var x:List.of(fact(closed,"MERGED",kept,1,UUID.randomUUID()),fact(kept,"DECEASED",null,1,UUID.randomUUID())))f.receive(a,x.sourceEventId().toString(),x);
  assertEquals(List.of(off),to);
  dispatcher(on,"now()-interval '1 hour'","now()+interval '8 hours'");to.clear();
  for(var x:List.of(fact(kept,"DEATH_CORRECTED",null,2,UUID.randomUUID()),fact(kept,"DECEASED",null,3,UUID.randomUUID())))f.receive(a,x.sourceEventId().toString(),x);
  assertEquals(List.of(on),to);
 }
 private void dispatcher(UUID who,String from,String until){
  admin().update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
   "VALUES(?,?,?,1,ARRAY['m25:dispatch'],true,"+from+","+until+",now()+interval '9 days',?,'test')",cell,facility,who,UUID.randomUUID());
 }
}
