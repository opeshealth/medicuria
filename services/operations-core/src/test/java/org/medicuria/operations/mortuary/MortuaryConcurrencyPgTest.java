package org.medicuria.operations.mortuary;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.operations.mortuary.MortuaryModels.*;

/**
 * Real races against PostgreSQL 18.6 as the restricted NOBYPASSRLS runtime role. Each racer uses its own connection through the store's
 * transaction template; a start latch releases them together. Outcomes are asserted by what the database holds afterwards, not by timing.
 */
final class MortuaryConcurrencyPgTest {
 private static void pgOnly(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private static String bay(){return "BAY-"+UUID.randomUUID().toString().substring(0,8);}
 private static final PatientIdentityGate OK=ref->PatientIdentityGate.Verdict.VERIFIED;

 private record Outcome(CaseView value,Throwable error){}
 private static List<Outcome> race(List<Callable<CaseView>> jobs)throws Exception{
  ExecutorService pool=Executors.newFixedThreadPool(jobs.size());
  CountDownLatch ready=new CountDownLatch(jobs.size()),go=new CountDownLatch(1);
  List<Future<Outcome>> futures=new ArrayList<>();
  for(var job:jobs)futures.add(pool.submit(()->{
   ready.countDown();go.await();
   try{return new Outcome(job.call(),null);}catch(Throwable t){return new Outcome(null,t);}
  }));
  assertTrue(ready.await(20,TimeUnit.SECONDS));
  go.countDown();
  List<Outcome> out=new ArrayList<>();
  for(var fu:futures)out.add(fu.get(60,TimeUnit.SECONDS));
  pool.shutdown();
  return out;
 }
 private static long succeeded(List<Outcome> o){return o.stream().filter(x->x.error()==null).count();}

 @Test void twoIntakesForTheSameDecedentCreateExactlyOneCase()throws Exception{
  pgOnly();
  var f=new MortuaryTestFlow(OK);
  UUID subject=UUID.randomUUID();
  f.roster(f.receiver);
  f.evidence(subject,null,"RECEIVE",0,"DEATH_CONFIRMED",MortuaryTestFlow.DEATH,null,null);
  f.evidence(subject,null,"RECEIVE",0,"IDENTITY_ATTESTED",MortuaryTestFlow.INTAKE_REF,null,null);
  f.evidence(subject,null,"RECEIVE",0,"INTAKE_AUTHORIZED","INTAKE-AUTH-338",null,null);
  f.evidence(subject,null,"RECEIVE",0,"BELONGINGS_SEALED","BELONG-SEAL-338",null,null);
  Callable<CaseView> job=()->f.store.receive(f.who(f.intake,"m27:intake"),new Intake(subject,MortuaryTestFlow.INTAKE_REF,MortuaryTestFlow.DEATH,
   "UNIT-338","INTAKE-AUTH-338","BELONG-SEAL-338",f.receiver,UUID.randomUUID()));
  var out=race(List.of(job,job,job));
  assertEquals(1,succeeded(out),"UNIQUE(cell,facility,decedent_ref) admits one case");
  assertEquals(1L,MortuaryTestFlow.admin().queryForObject("SELECT count(*) FROM medicuria_operations.mortuary_cases WHERE cell_id=? AND facility_id=? AND decedent_ref=?",
   Long.class,f.cell,f.fac,subject));
 }
 @Test void sameCommandRacingReplaysOneResultAndWritesOneAuditEvent()throws Exception{
  pgOnly();
  var f=new MortuaryTestFlow(OK);
  var c=f.receive(UUID.randomUUID());
  f.evidence(c.decedentRef(),c.caseId(),"IDENTIFY",c.version(),"IDENTITY_VERIFIED","ID-VERIFIED-338",null,null);
  var change=f.cmd("IDENTIFY",c.version(),"ID-VERIFIED-338",null,null,null,null);
  Callable<CaseView> job=()->f.store.change(f.who(f.officer,"m27:identify"),c.caseId(),change);
  var out=race(List.of(job,job,job,job));
  assertEquals(4,succeeded(out),"every racer with the same command id gets the same answer");
  for(var o:out)assertEquals(2L,o.value().version());
  assertEquals(2L,f.count("mortuary_audit_events",c.caseId()),"intake + one identify, not four");
  assertEquals(2L,f.count("mortuary_outbox",c.caseId()));
 }
 @Test void twoApproversRacingTheSameStepYieldOneApprovalAndOneStaleRefusal()throws Exception{
  pgOnly();
  var f=new MortuaryTestFlow(OK);
  var c=f.review(f.toStored(UUID.randomUUID(),bay()));
  f.authorizeEvidence(c);
  UUID second=UUID.randomUUID();
  var a=f.cmd("AUTHORIZE_RELEASE",c.version(),null,null,null,MortuaryTestFlow.RECIPIENT,MortuaryTestFlow.LEGAL);
  var b=f.cmd("AUTHORIZE_RELEASE",c.version(),null,null,null,MortuaryTestFlow.RECIPIENT,MortuaryTestFlow.LEGAL);
  var out=race(List.of(
   ()->f.store.change(f.who(f.approver,"m27:authorize"),c.caseId(),a),
   ()->f.store.change(f.who(second,"m27:authorize"),c.caseId(),b)));
  assertEquals(1,succeeded(out),"the case row lock serialises approvers; the loser sees a newer version");
  assertEquals(1L,MortuaryTestFlow.admin().queryForObject("SELECT count(*) FROM medicuria_operations.mortuary_release_reviews WHERE case_id=? AND stage='AUTHORIZE'",Long.class,c.caseId()));
  assertEquals("RELEASE_AUTHORIZED",f.store.one(f.who(f.officer,"m27:read"),c.caseId()).state());
 }
 @Test void twoHandoversRacingReleaseOnceAndConsumeCustodyOnce()throws Exception{
  pgOnly();
  var f=new MortuaryTestFlow(OK);
  var c=f.authorize(f.review(f.toStored(UUID.randomUUID(),bay())));
  f.handoverEvidence(c);
  UUID other=UUID.randomUUID();
  var a=f.cmd("HANDOVER",c.version(),"HANDOVER-338",null,null,MortuaryTestFlow.RECIPIENT,MortuaryTestFlow.LEGAL);
  var b=f.cmd("HANDOVER",c.version(),"HANDOVER-338",null,null,MortuaryTestFlow.RECIPIENT,MortuaryTestFlow.LEGAL);
  var out=race(List.of(
   ()->f.store.change(f.who(f.handover,"m27:handover"),c.caseId(),a),
   ()->f.store.change(f.who(other,"m27:handover"),c.caseId(),b)));
  assertEquals(1,succeeded(out));
  assertEquals(1L,MortuaryTestFlow.admin().queryForObject("SELECT count(*) FROM medicuria_operations.mortuary_custody_events WHERE case_id=? AND event_type='HANDOVER'",Long.class,c.caseId()));
 }
 @Test void twoCasesRacingForOnePhysicalBayLeaveOneOccupant()throws Exception{
  pgOnly();
  var f=new MortuaryTestFlow(OK);
  var one=f.identify(f.receive(UUID.randomUUID()));
  var two=f.identify(f.receive(UUID.randomUUID()));
  String shared=bay();
  f.roster(f.receiver);
  f.evidence(one.decedentRef(),one.caseId(),"STORE",one.version(),"STORAGE_SAFE","SAFE-BAY-338",shared,null);
  f.evidence(two.decedentRef(),two.caseId(),"STORE",two.version(),"STORAGE_SAFE","SAFE-BAY-338",shared,null);
  var out=race(List.of(
   ()->f.store.change(f.who(f.officer,"m27:store"),one.caseId(),f.cmd("STORE",one.version(),"SAFE-BAY-338",shared,f.receiver,null,null)),
   ()->f.store.change(f.who(f.officer,"m27:store"),two.caseId(),f.cmd("STORE",two.version(),"SAFE-BAY-338",shared,f.receiver,null,null))));
  assertEquals(1,succeeded(out),"mortuary_one_active_case_per_storage_bay admits one occupant");
  assertEquals(1L,MortuaryTestFlow.admin().queryForObject("SELECT count(*) FROM medicuria_operations.mortuary_cases WHERE cell_id=? AND facility_id=? AND current_storage=?",Long.class,f.cell,f.fac,shared));
 }
 /** The database itself, not only the Java workflow, refuses one person holding two release stages on the same case (UNIQUE(case,actor)). */
 @Test void databaseRefusesTheSameActorOnBothReleaseStagesEvenFromTheRuntimeRole(){
  pgOnly();
  var f=new MortuaryTestFlow(OK);
  var c=f.review(f.toStored(UUID.randomUUID(),bay()));
  var ds=MortuaryTestFlow.runtime();
  var tx=new TransactionTemplate(new DataSourceTransactionManager(ds));
  var jdbc=new JdbcTemplate(ds);
  var ex=assertThrows(org.springframework.dao.DataAccessException.class,()->tx.executeWithoutResult(s->{
   jdbc.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,f.cell.toString());
   jdbc.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,f.fac.toString());
   jdbc.update("INSERT INTO medicuria_operations.mortuary_release_reviews (approval_id,cell_id,facility_id,case_id,stage,actor_id,authority_ref,recipient_ref,case_version) VALUES(?,?,?,?,'AUTHORIZE',?,?,?,?)",
    UUID.randomUUID(),f.cell,f.fac,c.caseId(),f.reviewer,MortuaryTestFlow.LEGAL,MortuaryTestFlow.RECIPIENT,c.version()+1);
  }));
  assertNotNull(ex);
  assertEquals(1L,f.count("mortuary_release_reviews",c.caseId()));
 }
}
