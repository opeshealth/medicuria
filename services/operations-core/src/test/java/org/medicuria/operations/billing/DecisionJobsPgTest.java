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
 /** What the person may do after the pick, without the two marks for the stores. */
 private Set<String> rights(Actor a){
  Set<String> p=new HashSet<>(DecisionJobs.apply(a,host.admin()).permissions());p.removeIf(x->x.startsWith(DecisionJobs.HELD_BEFORE)||x.startsWith(DecisionJobs.BY_PICK));return p;
 }

 @Test void aPickGivesAndTakesTheDecisionAndNothingStoredChangesNothing(){
  ready();var f=host.new Fx(false).configured();
  Actor byRight=f.actor("m19:read","m19:discount_approve"),picked=f.actor("m19:read"),outside=f.actor("m21:read");
  holds(f,picked.actor(),"JOB_FINANCE_MANAGER");holds(f,outside.actor(),"JOB_FINANCE_MANAGER");
  assertEquals(byRight.permissions(),rights(byRight));assertEquals(picked.permissions(),rights(picked));
  pick(f,"M19",DecisionJobs.DISCOUNT,"BY_RIGHT,JOB_FINANCE_MANAGER");
  assertTrue(rights(byRight).contains("m19:discount_approve"));assertTrue(rights(picked).contains("m19:discount_approve"));
  pick(f,"M19",DecisionJobs.DISCOUNT,"JOB_FINANCE_MANAGER");
  assertEquals(Set.of("m19:read"),rights(byRight),"only the picked jobs are left");
  assertEquals(Set.of("m19:read","m19:discount_approve"),rights(picked));
  assertEquals(Set.of("m21:read"),rights(outside),"a pick lets nobody into billing");
  pick(f,"M19",DecisionJobs.DISCOUNT,"anything else");
  assertEquals(byRight.permissions(),rights(byRight),"a text that lost its form counts as the shipped one");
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
  assertEquals("own_access_forbidden",assertThrows(RuntimeException.class,()->DecisionJobs.refuseOwnGain(host.admin(),d,DecisionJobs.PURCHASE,null,pick)).getMessage());
  DecisionJobs.refuseOwnGain(host.admin(),d,DecisionJobs.PURCHASE,pick,"\"JOB_HOSPITAL_DIRECTOR,JOB_STOREKEEPER\"");   // has it already
  DecisionJobs.refuseOwnGain(host.admin(),o,DecisionJobs.PURCHASE,null,pick);
  assertThrows(RuntimeException.class,()->DecisionJobs.refuseOwnGain(host.admin(),h,DecisionJobs.PURCHASE,pick,"\"BY_RIGHT\""),"back to the right they hold");
  DecisionJobs.refuseOwnGain(host.admin(),d,"stock_requisition_jobs",null,pick);   // another setting
 }
 @Test void whoeverStandsInForThePickedDirectorDecidesWhatWasHandedOverAndNothingElse(){
  ready();var f=host.new Fx(false).configured();
  Actor buys=f.actor("m19:read","m21:read"),money=f.actor("m19:read","m21:read"),only=f.actor("m19:read","m21:read");
  for(Actor a:List.of(buys,money,only))holds(f,a.actor(),"JOB_STAND_IN_DIRECTOR");
  holds(f,buys.actor(),"JOB_STAND_IN_PURCHASES");holds(f,money.actor(),"JOB_HOSPITAL_DIRECTOR");
  pick(f,"M19",DecisionJobs.MONEY_BACK,"JOB_HOSPITAL_DIRECTOR");pick(f,"M21",DecisionJobs.PURCHASE,"JOB_HOSPITAL_DIRECTOR");
  assertEquals(Set.of("m19:read","m21:read","m21:approve"),rights(buys));
  assertEquals(Set.of("m19:read","m21:read","m19:refund_approve"),rights(money),"prices and refunds are told by the director's job beside the stand-in's");
  assertEquals(only.permissions(),rights(only));
  host.admin().update("UPDATE medicuria_operations.staff_job_holders SET active=false WHERE actor_id=?",buys.actor());
  assertEquals(buys.permissions(),rights(buys),"over with the period");
 }
 @Test void aPriceAndAShiftOfAColleagueFollowThePickInPostgresqlToo(){
  ready();var f=host.new Fx(false).configured();
  assertEquals(14,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.decision_job_rules()",Integer.class));
  for(String key:List.of(DecisionJobs.PRICES,DecisionJobs.SHIFT)){
   UUID who=UUID.randomUUID();pick(f,"M19",key,"JOB_FINANCE_MANAGER");
   var may="SELECT medicuria_operations.may_take_decision(?,?,?,'M19',?)";
   assertEquals(false,host.admin().queryForObject(may,Boolean.class,f.cell,f.fac,who,key));
   holds(f,who,"JOB_FINANCE_MANAGER");assertEquals(true,host.admin().queryForObject(may,Boolean.class,f.cell,f.fac,who,key));
  }
  Actor setup=f.actor("m19:read","m19:config_approve");assertEquals(Set.of("m19:read"),rights(setup),"a price is not decided by the side door of the setup right");
  UUID shift=f.openShift(f.cashierA,0);
  assertTrue(chain(assertThrows(Exception.class,()->f.cashier.closeShift(f.c(f.supervisor),shift,f.m("countedCashMinor",0)))).contains("decision_job_not_picked"));
  holds(f,f.supervisor.actor(),"JOB_FINANCE_MANAGER");f.cashier.closeShift(f.c(f.supervisor),shift,f.m("countedCashMinor",0));
 }
 @Test void aPickNobodyHoldsIsRefused(){
  ready();var f=host.new Fx(false).configured();Actor admin=f.actor("m19:config");UUID who=UUID.randomUUID();
  Runnable ask=()->DecisionJobs.refuseWithoutHolder(host.admin(),admin,DecisionJobs.DISCOUNT,"\"JOB_INSURANCE_OFFICER\"");
  assertEquals("picked_jobs_without_holder",assertThrows(RuntimeException.class,ask::run).getMessage());
  holds(f,who,"JOB_INSURANCE_OFFICER");assertThrows(RuntimeException.class,ask::run,"a job without a running access does not count");
  grant(f,who,"m19:read");ask.run();
  DecisionJobs.refuseWithoutHolder(host.admin(),admin,DecisionJobs.DISCOUNT,"\"BY_RIGHT,JOB_CASHIER\"");
 }
}
