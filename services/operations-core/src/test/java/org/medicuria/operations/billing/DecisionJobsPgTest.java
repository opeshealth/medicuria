package org.medicuria.operations.billing;

import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.api.DecisionJobs;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import static org.junit.jupiter.api.Assertions.*;

/** V1940 on real PostgreSQL: the hospital picks the jobs that decide about money and purchases. Synthetic fixtures only. */
final class DecisionJobsPgTest {
 private final BillingPgTest host=new BillingPgTest();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private static String chain(Throwable t){StringBuilder b=new StringBuilder();for(;t!=null;t=t.getCause())b.append(t.getMessage()).append('\n');return b.toString();}
 private void holds(BillingPgTest.Fx f,UUID who,String job){
  host.admin().update("INSERT INTO medicuria_operations.staff_job_holders(cell_id,facility_id,actor_id,profile_code,source_ref,ends_at) VALUES(?,?,?,?,'job-assignment',now()+interval '1 day')",f.cell,f.fac,who,job);
 }
 private void grant(BillingPgTest.Fx f,UUID who,String right){
  host.admin().update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
   "VALUES(?,?,?,1,ARRAY[?],true,now()-interval '1 hour',now()+interval '1 hour',now()+interval '1 day',?,'test')",f.cell,f.fac,who,right,UUID.randomUUID());
 }
 /** As the deployment writes it: no hospital is named for the transaction, so the rule for changes does not hold it. */
 private void pick(BillingPgTest.Fx f,String module,String key,String jobs){
  host.admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,?,?,to_jsonb(?::text),?) "+
   "ON CONFLICT(cell_id,facility_id,module_id,setting_key) DO UPDATE SET value=EXCLUDED.value,version=facility_settings.version+1",f.cell,f.fac,module,key,jobs,UUID.randomUUID());
 }
 private Set<String> rights(Actor a,String module){return DecisionJobs.apply(a,module,host.admin()).permissions();}

 @Test void aPickGivesAndTakesTheDecisionAndNothingStoredChangesNothing(){
  ready();var f=host.new Fx(false).configured();
  Actor byRight=f.actor("m19:read","m19:discount_approve"),picked=f.actor("m19:read"),outside=f.actor("m21:read");
  holds(f,picked.actor(),"JOB_FINANCE_MANAGER");holds(f,outside.actor(),"JOB_FINANCE_MANAGER");
  assertEquals(byRight.permissions(),rights(byRight,"M19"));assertEquals(picked.permissions(),rights(picked,"M19"));
  pick(f,"M19",DecisionJobs.DISCOUNT,"BY_RIGHT,JOB_FINANCE_MANAGER");
  assertTrue(rights(byRight,"M19").contains("m19:discount_approve"));assertTrue(rights(picked,"M19").contains("m19:discount_approve"));
  pick(f,"M19",DecisionJobs.DISCOUNT,"JOB_FINANCE_MANAGER");
  assertEquals(Set.of("m19:read"),rights(byRight,"M19"),"only the picked jobs are left");
  assertEquals(Set.of("m19:read","m19:discount_approve"),rights(picked,"M19"));
  assertEquals(Set.of("m21:read"),rights(outside,"M19"),"a pick lets nobody into billing");
  assertEquals(picked.permissions(),rights(picked,"M21"),"another module is not touched");
  pick(f,"M19",DecisionJobs.DISCOUNT,"anything else");
  assertEquals(byRight.permissions(),rights(byRight,"M19"),"a text that lost its form counts as the shipped one");
 }
 @Test void postgresqlRefusesADecisionOfAJobThatWasNotPicked(){
  ready();var f=host.new Fx(false).configured();UUID acct=f.account();
  UUID id=f.id(f.billing.capture(f.c(f.clerk),f.m("accountId",acct.toString(),"chargeCode","CC1","quantity",1,"sourceKind","ORDER","sourceRef","pick-1")),"chargeId");
  f.billing.requestDiscount(f.c(f.clerk),id,f.m("discountMinor",300,"basisRef","TEST-POLICY"));
  pick(f,"M19",DecisionJobs.DISCOUNT,"JOB_HOSPITAL_DIRECTOR");
  // The right is on the actor here, as if the service had not looked: the database still refuses.
  assertTrue(chain(assertThrows(Exception.class,()->f.billing.decideDiscount(f.c(f.discounter),id,f.m("decision","APPROVE")))).contains("decision_job_not_picked"));
  holds(f,f.discounter.actor(),"JOB_HOSPITAL_DIRECTOR");
  assertEquals(700L,((Number)f.billing.decideDiscount(f.c(f.discounter),id,f.m("decision","APPROVE")).get("netMinor")).longValue());
 }
 @Test void nobodyGivesThemselvesTheDecision(){
  ready();var f=host.new Fx(false).configured();UUID director=UUID.randomUUID(),holder=UUID.randomUUID(),other=UUID.randomUUID();
  holds(f,director,"JOB_HOSPITAL_DIRECTOR");grant(f,holder,"m21:approve");
  String pick="\"JOB_HOSPITAL_DIRECTOR\"";
  Actor d=new Actor(director,f.cell,f.fac,Set.of("m21:configure")),h=new Actor(holder,f.cell,f.fac,Set.of("m21:configure")),o=new Actor(other,f.cell,f.fac,Set.of("m21:configure"));
  assertEquals("own_access_forbidden",assertThrows(RuntimeException.class,()->DecisionJobs.refuseOwnGain(host.admin(),d,"M21",DecisionJobs.PURCHASE,null,pick)).getMessage());
  DecisionJobs.refuseOwnGain(host.admin(),d,"M21",DecisionJobs.PURCHASE,pick,"\"JOB_HOSPITAL_DIRECTOR,JOB_STOREKEEPER\"");   // has it already
  DecisionJobs.refuseOwnGain(host.admin(),o,"M21",DecisionJobs.PURCHASE,null,pick);
  assertThrows(RuntimeException.class,()->DecisionJobs.refuseOwnGain(host.admin(),h,"M21",DecisionJobs.PURCHASE,pick,"\"BY_RIGHT\""),"back to the right they hold");
  DecisionJobs.refuseOwnGain(host.admin(),d,"M21","stock_requisition_jobs",null,pick);   // another setting
 }
}
