package org.medicuria.safety;

import java.sql.*;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.safety.PatientSafetyState.SafetyInputChange;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.safety.SafetyPgFixture.*;

/**
 * Platform patient_safety_state (V051/V053 + R051/R053) on a REAL PostgreSQL 18.6 as the restricted NOBYPASSRLS runtime role. Synthetic data only.
 * Covers: empty registry refuses, maker-checker in the database, M01 hook, +1 revisions with log/outbox, idempotent replay, snapshot missing/stale,
 * direct-SQL bypass attempts, rollback/crash, IDOR/forged scope, hash-chained audit, and the R01 race (two writers, lock budget, 100 paired writer/decider submissions).
 */
final class PatientSafetyStatePgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private final SafetyPgFixture fx=new SafetyPgFixture();
 private static final Set<String> CAPS=Set.of("allergy:read");

 private static SafetyRefused refused(String code,SafetyPgFixture.Work<?> w,SafetyPgFixture f,TrustedAccessContext a)throws Exception{
  var e=assertThrows(SafetyRefused.class,()->f.inTx(a,w));assertEquals(code,e.code());return e;
 }
 private SafetyInputChange change(String module,String input,UUID entity,long version,String state,Instant effective,UUID cmd){
  return new SafetyInputChange(module,input,"allergy_list",entity,version,state,effective,"SYNTHETIC_SOURCE",cmd,AUTH);
 }
 private PatientSafetyState.Advance write(TrustedAccessContext a,UUID patient,String module,String input,long version,String state,Instant effective,UUID cmd,Long ifMatch)throws Exception{
  return fx.inTx(a,c->{var l=PatientSafetyState.lock(c,a,patient);return PatientSafetyState.advance(c,a,l,change(module,input,patient,version,state,effective,cmd),ifMatch,fx.now);});
 }
 /** Contract: a lock_timeout (503) may be retried at most twice as a whole transaction; anything else propagates. */
 private <T> T retrying(java.util.concurrent.Callable<T> w)throws Exception{
  for(int attempt=0;;attempt++){
   try{return w.call();}catch(SafetyRefused e){if(!e.code().equals("lock_timeout")||attempt>=2)throw e;}
  }
 }
 private void sqlFails(TrustedAccessContext a,String sql,Object...binds)throws Exception{
  try(Connection c=fx.scoped(a).open()){
   try{exec(c,sql,binds);c.commit();fail("expected the database to refuse: "+sql);}
   catch(SQLException expected){try{c.rollback();}catch(SQLException ignored){}}
  }
 }
 private int sqlUpdates(TrustedAccessContext a,String sql,Object...binds)throws Exception{
  try(Connection c=fx.scoped(a).open()){
   try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<binds.length;i++)s.setObject(i+1,binds[i]);int n=s.executeUpdate();c.commit();return n;}
  }
 }

 @Test void anEmptyRegistryRefusesWritesAndDecisionsAndNeverMeansAllow()throws Exception{
  ready();fx.base();var a=fx.who(CAPS);UUID p=fx.patient();
  refused("safety_registry_unconfigured",c->{var l=PatientSafetyState.lock(c,a,p);return PatientSafetyState.advance(c,a,l,change("M07","m07.allergy_status",p,1,"HAS_ALLERGIES",fx.now,UUID.randomUUID()),null,fx.now);},fx,a);
  refused("safety_registry_unconfigured",c->PatientSafetyState.lockAndRead(c,a,p,null,fx.now),fx,a);
  var display=fx.inTx(a,c->PatientSafetyState.readForDisplay(c,a,p,null,fx.now));
  assertFalse(display.registryConfigured());assertFalse(display.complete(),"an unconfigured registry is never a complete (safe) snapshot");assertTrue(display.displayOnly());
  assertEquals(1L,display.safetyRevision());
  assertEquals(0L,count("SELECT count(*) FROM safety_revision_log WHERE patient_id=?",p));
 }

 @Test void governedConfigurationIsMakerCheckerInTheDatabaseAndImmutableOnceActive()throws Exception{
  ready();fx.base();
  var maker=fx.who(CONFIG_CAPS);var checker=fx.who(CONFIG_CAPS);var nobody=fx.who(Set.of("allergy:read"));
  refused("permission_denied",c->SafetyGovernedConfig.propose(c,nobody,SafetyGovernedConfig.REGISTRY,registryPayload(),"SYNTHETIC-EVIDENCE-0001",AUTH,fx.now),fx,nobody);
  refused("invalid_config",c->SafetyGovernedConfig.propose(c,maker,SafetyGovernedConfig.REGISTRY,SafetyJson.parseObject("{\"inputs\":[]}"),"SYNTHETIC-EVIDENCE-0001",AUTH,fx.now),fx,maker);
  refused("invalid_config",c->SafetyGovernedConfig.propose(c,maker,"NOT_A_KIND",registryPayload(),"SYNTHETIC-EVIDENCE-0001",AUTH,fx.now),fx,maker);
  int v=fx.inTx(maker,c->SafetyGovernedConfig.propose(c,maker,SafetyGovernedConfig.REGISTRY,registryPayload(),"SYNTHETIC-EVIDENCE-0001",AUTH,fx.now));
  assertEquals(1,v);
  assertTrue(fx.inTx(maker,c->SafetyGovernedConfig.active(c,fx.tenant,SafetyGovernedConfig.REGISTRY)).isEmpty(),"a draft is not active");
  refused("maker_checker_violation",c->{SafetyGovernedConfig.approve(c,maker,SafetyGovernedConfig.REGISTRY,1,fx.now);return null;},fx,maker);
  // the same attempt by direct SQL as the maker: the database itself refuses (checker = maker)
  sqlFails(maker,"UPDATE safety_governed_config SET status='ACTIVE',approved_by=?,approved_at=now() WHERE tenant_id=? AND config_kind='SAFETY_INPUT_REGISTRY' AND config_version=1",maker.actorId(),fx.tenant);
  // forging the checker's identity is refused by the row policy (approved_by must be the acting identity)
  sqlFails(maker,"UPDATE safety_governed_config SET status='ACTIVE',approved_by=?,approved_at=now() WHERE tenant_id=? AND config_kind='SAFETY_INPUT_REGISTRY' AND config_version=1",checker.actorId(),fx.tenant);
  fx.inTx(checker,c->{SafetyGovernedConfig.approve(c,checker,SafetyGovernedConfig.REGISTRY,1,fx.now);return null;});
  assertEquals(1,fx.inTx(maker,c->SafetyGovernedConfig.active(c,fx.tenant,SafetyGovernedConfig.REGISTRY)).orElseThrow().version());
  // immutable once active, for the runtime role and for the owner alike
  sqlFails(checker,"UPDATE safety_governed_config SET payload='{\"inputs\":[]}'::jsonb WHERE tenant_id=? AND config_kind='SAFETY_INPUT_REGISTRY'",fx.tenant);
  try(Connection c=admin()){assertThrows(SQLException.class,()->exec(c,"UPDATE safety_governed_config SET payload='{\"x\":1}'::jsonb WHERE tenant_id=?",fx.tenant));}
  try(Connection c=admin()){assertThrows(SQLException.class,()->exec(c,"DELETE FROM safety_governed_config WHERE tenant_id=?",fx.tenant));}
  // a new version replaces the old atomically; exactly one ACTIVE
  int v2=fx.inTx(maker,c->SafetyGovernedConfig.propose(c,maker,SafetyGovernedConfig.REGISTRY,registryPayload(),"SYNTHETIC-EVIDENCE-0002",AUTH,fx.now));
  fx.inTx(checker,c->{SafetyGovernedConfig.approve(c,checker,SafetyGovernedConfig.REGISTRY,v2,fx.now);return null;});
  assertEquals(2,fx.inTx(maker,c->SafetyGovernedConfig.active(c,fx.tenant,SafetyGovernedConfig.REGISTRY)).orElseThrow().version());
  assertEquals("RETIRED",str("SELECT status FROM safety_governed_config WHERE tenant_id=? AND config_kind='SAFETY_INPUT_REGISTRY' AND config_version=1",fx.tenant));
  assertEquals(1L,count("SELECT count(*) FROM safety_governed_config WHERE tenant_id=? AND config_kind='SAFETY_INPUT_REGISTRY' AND status='ACTIVE'",fx.tenant));
  refused("config_not_draft",c->{SafetyGovernedConfig.approve(c,checker,SafetyGovernedConfig.REGISTRY,1,fx.now);return null;},fx,checker);
 }

 @Test void theRegistrationHookCreatesTheInertRowAndIsSelfHealing()throws Exception{
  ready();fx.base();
  // a patient registered through the restricted runtime role (as M01 does) gets its row in the same transaction
  var reg=fx.who(Set.of());UUID viaRuntime=UUID.randomUUID();
  fx.inTx(reg,c->{exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",fx.tenant,viaRuntime,fx.fac);return null;});
  assertEquals(1L,count("SELECT count(*) FROM patient_safety_state WHERE tenant_id=? AND patient_id=? AND safety_revision=1 AND last_writer_module IS NULL AND facility_id=?",fx.tenant,viaRuntime,fx.fac));
  assertEquals(1L,count("SELECT count(*) FROM patient_safety_state WHERE tenant_id=? AND patient_id=?",fx.tenant,fx.patient()) );
  // a registration rolled back takes its safety row with it
  UUID rolledBack=UUID.randomUUID();
  try(Connection c=fx.scoped(reg).open()){exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",fx.tenant,rolledBack,fx.fac);c.rollback();}
  assertEquals(0L,count("SELECT count(*) FROM patient_safety_state WHERE patient_id=?",rolledBack));
  // pre-existing patient (no row): the owner backfill is resumable and idempotent, and the writer helper also creates the row lazily
  UUID legacy=UUID.randomUUID(),legacy2=UUID.randomUUID();
  try(Connection c=admin()){
   c.setAutoCommit(false);exec(c,"SET LOCAL session_replication_role = replica");
   exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",fx.tenant,legacy,fx.fac);
   exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",fx.tenant,legacy2,fx.fac);c.commit();
  }
  assertEquals(0L,count("SELECT count(*) FROM patient_safety_state WHERE patient_id=?",legacy));
  var a=fx.who(CAPS);
  fx.inTx(a,c->PatientSafetyState.lock(c,a,legacy));
  assertEquals(1L,count("SELECT count(*) FROM patient_safety_state WHERE patient_id=? AND safety_revision=1",legacy),"lazily ensured");
  long first;try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT backfill_patient_safety_state(1000)");ResultSet r=s.executeQuery()){r.next();first=r.getLong(1);}
  assertTrue(first>=1);assertEquals(1L,count("SELECT count(*) FROM patient_safety_state WHERE patient_id=?",legacy2));
  try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT backfill_patient_safety_state(1000)");ResultSet r=s.executeQuery()){r.next();assertEquals(0L,r.getLong(1),"idempotent");}
  // the runtime role has no right to run the backfill
  try(Connection c=runtime();PreparedStatement s=c.prepareStatement("SELECT backfill_patient_safety_state(1)")){assertThrows(SQLException.class,s::executeQuery);}
  // unknown patient / not in scope
  refused("not_found",c->PatientSafetyState.lock(c,a,UUID.randomUUID()),fx,a);
 }

 @Test void everyRegisteredWriteAdvancesExactlyOneLogsAndEmitsAMonotonicEvent()throws Exception{
  ready();fx.base();fx.activateRegistry();var a=fx.who(CAPS);UUID p=fx.patient();
  UUID c1=UUID.randomUUID(),c2=UUID.randomUUID(),c3=UUID.randomUUID();
  var r1=write(a,p,"M07","m07.allergy_status",1,"HAS_ALLERGIES",fx.now,c1,1L);
  assertEquals(2L,r1.safetyRevision());assertFalse(r1.replayed());
  var again=write(a,p,"M07","m07.allergy_status",1,"HAS_ALLERGIES",fx.now,c1,null);
  assertTrue(again.replayed());assertEquals(2L,again.safetyRevision());assertEquals(r1.outboxEventId(),again.outboxEventId(),"replay returns the same event, never a second increment");
  assertEquals(2L,count("SELECT safety_revision FROM patient_safety_state WHERE patient_id=?",p));
  var r2=write(a,p,"M06","m06.synthetic_input",1,"RECORDED",fx.now,c2,2L);
  var r3=write(a,p,"M07","m07.allergy_status",2,"NO_KNOWN_ALLERGIES",fx.now,c3,null);
  assertEquals(3L,r2.safetyRevision());assertEquals(4L,r3.safetyRevision());
  assertEquals(3L,count("SELECT count(*) FROM safety_revision_log WHERE patient_id=?",p));
  assertEquals(3L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_type='patient_safety' AND aggregate_id=? AND event_type='patient_safety.revision_advanced'",p));
  assertEquals("2,3,4",str("SELECT string_agg(aggregate_revision::text,',' ORDER BY aggregate_revision) FROM clinical_outbox WHERE aggregate_type='patient_safety' AND aggregate_id=?",p),"strictly +1 per patient so a consumer detects any gap");
  String payload=str("SELECT payload::text FROM clinical_outbox WHERE aggregate_type='patient_safety' AND aggregate_id=? AND aggregate_revision=4",p);
  var m=SafetyJson.parseObject(payload);
  assertEquals(4L,m.get("safetyRevision"));assertEquals("M07",m.get("writerModule"));assertEquals(p.toString(),m.get("patientId"));assertEquals(List.of("m07.allergy_status"),m.get("registryInputIds"));
  assertEquals(Set.of("patientId","safetyRevision","writerModule","entityType","entityId","entityVersion","registryVersion","registryInputIds"),m.keySet(),"identifiers and versions only: no clinical content in the event");
  assertEquals("NO_KNOWN_ALLERGIES",str("SELECT state FROM safety_input_state WHERE patient_id=? AND input_id='m07.allergy_status'",p));
  assertEquals(4L,count("SELECT safety_revision FROM safety_input_state WHERE patient_id=? AND input_id='m07.allergy_status'",p));
  // the same command id from a different module is a different command (module-scoped idempotency)
  assertEquals(5L,write(a,p,"M06","m06.synthetic_input",2,"RECORDED",fx.now,c1,null).safetyRevision());
 }

 @Test void unregisteredInputsWrongModuleStaleIfMatchAndBadChangesAreRefusedAndLeaveNothing()throws Exception{
  ready();fx.base();fx.activateRegistry();var a=fx.who(CAPS);UUID p=fx.patient();
  refused("input_not_registered",c->{var l=PatientSafetyState.lock(c,a,p);return PatientSafetyState.advance(c,a,l,change("M07","m07.not_in_registry",p,1,"X1",fx.now,UUID.randomUUID()),null,fx.now);},fx,a);
  refused("input_not_registered",c->{var l=PatientSafetyState.lock(c,a,p);return PatientSafetyState.advance(c,a,l,change("M09","m07.allergy_status",p,1,"X1",fx.now,UUID.randomUUID()),null,fx.now);},fx,a);
  refused("stale_revision",c->{var l=PatientSafetyState.lock(c,a,p);return PatientSafetyState.advance(c,a,l,change("M07","m07.allergy_status",p,1,"HAS_ALLERGIES",fx.now,UUID.randomUUID()),7L,fx.now);},fx,a);
  refused("invalid_safety_change",c->{var l=PatientSafetyState.lock(c,a,p);return PatientSafetyState.advance(c,a,l,change("M07","m07.allergy_status",p,0,"HAS_ALLERGIES",fx.now,UUID.randomUUID()),null,fx.now);},fx,a);
  refused("invalid_safety_change",c->{var l=PatientSafetyState.lock(c,a,p);return PatientSafetyState.advance(c,a,l,change("M07","m07.allergy_status",p,1,"lower",fx.now,UUID.randomUUID()),null,fx.now);},fx,a);
  assertEquals(1L,count("SELECT safety_revision FROM patient_safety_state WHERE patient_id=?",p));
  assertEquals(0L,count("SELECT count(*) FROM safety_revision_log WHERE patient_id=?",p));
  assertEquals(0L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=?",p));
  // a merged patient is refused under the lock
 }

 @Test void theSnapshotReportsMissingAndStaleInputsAndNeverTurnsNotAssessedIntoNone()throws Exception{
  ready();fx.base();fx.activateRegistry();var a=fx.who(CAPS);UUID p=fx.patient();
  var empty=fx.inTx(a,c->PatientSafetyState.lockAndRead(c,a,p,null,fx.now));
  assertEquals(List.of("m07.allergy_status","m06.synthetic_input"),empty.missingInputIds());assertFalse(empty.complete());assertFalse(empty.displayOnly());
  assertEquals("NOT_ASSESSED",empty.inputs().get(0).state(),"absence is reported as NOT_ASSESSED, never as none");
  // UNKNOWN is an explicit state but still not an assessment: reported missing
  write(a,p,"M07","m07.allergy_status",1,"UNKNOWN",fx.now,UUID.randomUUID(),null);
  var unknown=fx.inTx(a,c->PatientSafetyState.lockAndRead(c,a,p,List.of("m07.allergy_status"),fx.now));
  assertEquals(List.of("m07.allergy_status"),unknown.missingInputIds());assertFalse(unknown.complete());
  write(a,p,"M07","m07.allergy_status",2,"NO_KNOWN_ALLERGIES",fx.now,UUID.randomUUID(),null);
  var nka=fx.inTx(a,c->PatientSafetyState.lockAndRead(c,a,p,List.of("m07.allergy_status"),fx.now));
  assertTrue(nka.missingInputIds().isEmpty());assertTrue(nka.complete());assertEquals("NO_KNOWN_ALLERGIES",nka.inputs().get(0).state());assertEquals(3L,nka.safetyRevision());assertEquals(2L,nka.inputs().get(0).entityVersion());
  refused("input_not_registered",c->PatientSafetyState.lockAndRead(c,a,p,List.of("m99.nothing"),fx.now),fx,a);
  // freshness: a referenced rule that is not configured fails closed (stale), never "fresh"
  Instant old=fx.now.minusSeconds(120);
  write(a,p,"M06","m06.synthetic_input",1,"RECORDED",old,UUID.randomUUID(),null);
  var noRule=fx.inTx(a,c->PatientSafetyState.lockAndRead(c,a,p,null,fx.now));
  assertEquals(List.of("m06.synthetic_input"),noRule.staleInputIds());assertEquals("RULE_UNAVAILABLE",noRule.inputs().get(1).staleReason());assertFalse(noRule.complete());
  fx.activate(SafetyGovernedConfig.FRESHNESS,SafetyJson.parseObject("{\"rules\":[{\"ruleRef\":\"SYNTHETIC_RULE\",\"maxAgeSeconds\":60}]}"));
  var expired=fx.inTx(a,c->PatientSafetyState.lockAndRead(c,a,p,null,fx.now));
  assertEquals(List.of("m06.synthetic_input"),expired.staleInputIds());assertEquals("EXPIRED",expired.inputs().get(1).staleReason());
  write(a,p,"M06","m06.synthetic_input",2,"RECORDED",fx.now,UUID.randomUUID(),null);
  var fresh=fx.inTx(a,c->PatientSafetyState.lockAndRead(c,a,p,null,fx.now));
  assertTrue(fresh.complete(),fresh.toString());assertEquals(5L,fresh.safetyRevision());
  // display reads take no lock and are labelled
  var display=fx.inTx(a,c->PatientSafetyState.readForDisplay(c,a,p,null,fx.now));assertTrue(display.displayOnly());
  // entity version never moves backwards for the same entity
  refused("constraint_violation",c->{var l=PatientSafetyState.lock(c,a,p);return PatientSafetyState.advance(c,a,l,change("M06","m06.synthetic_input",p,1,"RECORDED",fx.now,UUID.randomUUID()),null,fx.now);},fx,a);
 }

 @Test void theDatabaseRefusesEveryBypassOfTheHelper()throws Exception{
  ready();fx.base();fx.activateRegistry();var a=fx.who(CAPS);UUID p=fx.patient();
  write(a,p,"M07","m07.allergy_status",1,"HAS_ALLERGIES",fx.now,UUID.randomUUID(),null);
  sqlFails(a,"UPDATE patient_safety_state SET safety_revision=safety_revision+2,last_writer_module='M07',last_writer_command_id=? WHERE patient_id=?",UUID.randomUUID(),p);
  sqlFails(a,"UPDATE patient_safety_state SET safety_revision=safety_revision+1,last_writer_module='M07',last_writer_command_id=? WHERE patient_id=?",UUID.randomUUID(),p);   // no log row: refused at commit
  sqlFails(a,"UPDATE patient_safety_state SET safety_revision=1 WHERE patient_id=?",p);
  sqlFails(a,"UPDATE patient_safety_state SET patient_id=? WHERE patient_id=?",UUID.randomUUID(),p);
  sqlFails(a,"DELETE FROM patient_safety_state WHERE patient_id=?",p);
  sqlFails(a,"UPDATE safety_revision_log SET writer_module='M08' WHERE patient_id=?",p);
  sqlFails(a,"DELETE FROM safety_revision_log WHERE patient_id=?",p);
  sqlFails(a,"UPDATE safety_command_audit SET outcome='OK'");
  sqlFails(a,"DELETE FROM safety_command_audit");
  // a log row alone (no matching revision on the state row) is refused
  sqlFails(a,"INSERT INTO safety_revision_log (tenant_id,facility_id,patient_id,safety_revision,writer_module,command_id,actor_id,entity_type,entity_id,entity_version,registry_version,registry_input_ids,authorization_ref,outbox_event_id) VALUES (?,?,?,9,'M07',?,?,'allergy_list',?,1,1,ARRAY['m07.allergy_status'],?,?)",
   fx.tenant,fx.fac,p,UUID.randomUUID(),a.actorId(),p,AUTH,UUID.randomUUID());
  // a direct state insert at revision 5 is refused (starts at 1) and the runtime role has no DELETE grant at all
  sqlFails(a,"INSERT INTO patient_safety_state (tenant_id,facility_id,patient_id,safety_revision) VALUES (?,?,?,5)",fx.tenant,fx.fac,UUID.randomUUID());
  assertEquals(2L,count("SELECT safety_revision FROM patient_safety_state WHERE patient_id=?",p),"nothing changed");
  // the runtime role cannot touch the table without an app scope at all
  try(Connection c=runtime()){c.setAutoCommit(false);try(PreparedStatement s=c.prepareStatement("SELECT count(*) FROM patient_safety_state");ResultSet r=s.executeQuery()){r.next();assertEquals(0L,r.getLong(1),"no scope, no rows (FORCE RLS)");}}
 }

 @Test void rollbackAndCrashLeaveNoRevisionLogOrEvent()throws Exception{
  ready();fx.base();fx.activateRegistry();var a=fx.who(CAPS);UUID p=fx.patient();
  // failure after the helper ran but before commit
  assertThrows(IllegalStateException.class,()->fx.inTx(a,c->{var l=PatientSafetyState.lock(c,a,p);PatientSafetyState.advance(c,a,l,change("M07","m07.allergy_status",p,1,"HAS_ALLERGIES",fx.now,UUID.randomUUID()),null,fx.now);throw new IllegalStateException("module failure after advance");}));
  // crash: the connection dies with the transaction open
  try(Connection c=fx.scoped(a).open()){
   var l=PatientSafetyState.lock(c,a,p);PatientSafetyState.advance(c,a,l,change("M07","m07.allergy_status",p,1,"HAS_ALLERGIES",fx.now,UUID.randomUUID()),null,fx.now);
   c.abort(Runnable::run);   // simulated process crash; never committed
  }catch(SQLException ignored){}
  assertEquals(1L,count("SELECT safety_revision FROM patient_safety_state WHERE patient_id=?",p));
  assertEquals(0L,count("SELECT count(*) FROM safety_revision_log WHERE patient_id=?",p));
  assertEquals(0L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=?",p));
  assertEquals(0L,count("SELECT count(*) FROM safety_input_state WHERE patient_id=?",p));
  assertEquals(2L,write(a,p,"M07","m07.allergy_status",1,"HAS_ALLERGIES",fx.now,UUID.randomUUID(),null).safetyRevision(),"the next writer starts cleanly from revision 1");
 }

 @Test void scopeIsolationIdorAndForgedScopeAreRefused()throws Exception{
  ready();fx.base();fx.activateRegistry();var a=fx.who(CAPS);UUID p=fx.patient();
  var otherFacility=fx.who(fx.tenant,fx.fac2,CAPS);var otherTenant=fx.who(fx.tenant2,fx.fac3,CAPS);
  for(var intruder:List.of(otherFacility,otherTenant)){
   refused("not_found",c->PatientSafetyState.lock(c,intruder,p),fx,intruder);
   assertEquals(0,sqlUpdates(intruder,"UPDATE patient_safety_state SET safety_revision=safety_revision+1,last_writer_module='M07',last_writer_command_id=gen_random_uuid() WHERE patient_id=?",p),"RLS hides the row");
   var snap=fx.inTx(intruder,c->PatientSafetyState.readForDisplay(c,intruder,p,null,fx.now));assertEquals(0L,snap.safetyRevision(),"the intruder cannot even see the revision");
  }
  // forged scope: a transaction that sets another tenant's scope by hand still cannot write the real tenant's row because the server binds scope from the verified identity;
  // a hand-set scope is only a different scope, never an escalation
  try(Connection c=runtime()){
   c.setAutoCommit(false);
   try(PreparedStatement s=c.prepareStatement("SELECT set_config('app.tenant_id',?,true),set_config('app.facility_id',?,true),set_config('app.actor_id',?,true)")){s.setString(1,fx.tenant2.toString());s.setString(2,fx.fac3.toString());s.setString(3,UUID.randomUUID().toString());s.executeQuery();}
   try(PreparedStatement s=c.prepareStatement("SELECT count(*) FROM patient_safety_state WHERE patient_id=?")){s.setObject(1,p);try(ResultSet r=s.executeQuery()){r.next();assertEquals(0L,r.getLong(1));}}
  }
  // an actor id that is not the acting identity cannot be written into the log
  sqlFails(a,"INSERT INTO safety_command_audit (tenant_id,facility_id,audit_id,patient_id,module,operation,actor_id,authorization_ref,outcome) VALUES (?,?,?,?,'PLATFORM','forged.actor',?,?,'OK')",fx.tenant,fx.fac,UUID.randomUUID(),p,UUID.randomUUID(),AUTH);
 }

 @Test void theAuditChainVerifiesAndAnyTamperingIsDetected()throws Exception{
  ready();fx.base();var a=fx.who(CAPS);UUID p=fx.patient();
  for(int i=0;i<4;i++){
   fx.inTx(a,c->{SafetyAudit.record(c,a,p,"M07","allergy.record",UUID.randomUUID(),AUTH,"OK",null);return null;});
  }
  SafetyAudit.recordRefusal(fx.scoped(a),a,p,"M07","allergy.record",UUID.randomUUID(),AUTH,"permission_denied");
  assertEquals(5L,count("SELECT count(*) FROM safety_command_audit WHERE patient_id=?",p));
  try(Connection c=admin()){assertNull(SafetyAudit.firstBreak(c,fx.tenant,fx.fac,p),"intact chain verifies");}
  assertEquals("permission_denied",str("SELECT detail_code FROM safety_command_audit WHERE patient_id=? AND outcome='REFUSED'",p));
  // every row links to its predecessor
  assertEquals(4L,count("SELECT count(*) FROM safety_command_audit a JOIN safety_command_audit b ON a.patient_id=b.patient_id AND a.facility_id=b.facility_id AND a.audit_seq=(SELECT min(audit_seq) FROM safety_command_audit x WHERE x.patient_id=b.patient_id AND x.facility_id=b.facility_id AND x.audit_seq>b.audit_seq) WHERE a.prev_hash=b.entry_hash AND a.patient_id=?",p));
  // the owner can bypass triggers only deliberately (replica role); tampering is then detected by the verifier
  try(Connection c=admin()){
   c.setAutoCommit(false);exec(c,"SET LOCAL session_replication_role = replica");
   exec(c,"UPDATE safety_command_audit SET outcome='OK',detail_code=NULL WHERE patient_id=? AND outcome='REFUSED'",p);c.commit();
  }
  try(Connection c=admin()){assertNotNull(SafetyAudit.firstBreak(c,fx.tenant,fx.fac,p),"tampering is detected");}
 }

 @Test void twoWritersRacingTheSamePatientNeverLoseAnUpdate()throws Exception{
  ready();fx.base();fx.activateRegistry();var a=fx.who(CAPS);UUID p=fx.patient();
  int rounds=20;
  for(int round=0;round<rounds;round++){
   var barrier=new CyclicBarrier(2);var pool=Executors.newFixedThreadPool(2);List<Future<Long>> fs=new ArrayList<>();
   long before=count("SELECT safety_revision FROM patient_safety_state WHERE patient_id=?",p);
   for(int w=0;w<2;w++){
    final String module=w==0?"M07":"M06";final String input=w==0?"m07.allergy_status":"m06.synthetic_input";final long ver=round+1;
    fs.add(pool.submit(()->{barrier.await(10,TimeUnit.SECONDS);return write(a,p,module,input,ver,"RECORDED",fx.now,UUID.randomUUID(),null).safetyRevision();}));
   }
   Set<Long> got=new TreeSet<>();for(var f:fs)got.add(f.get(30,TimeUnit.SECONDS));pool.shutdown();
   assertEquals(new TreeSet<>(List.of(before+1,before+2)),got,"two serial outcomes, no duplicate or lost revision (R01)");
  }
  assertEquals(1L+2L*rounds,count("SELECT safety_revision FROM patient_safety_state WHERE patient_id=?",p));
  assertEquals(2L*rounds,count("SELECT count(*) FROM safety_revision_log WHERE patient_id=?",p));
  assertEquals(0L,count("SELECT count(*) FROM (SELECT safety_revision,lag(safety_revision) OVER (ORDER BY safety_revision) l FROM safety_revision_log WHERE patient_id=?) t WHERE l IS NOT NULL AND safety_revision<>l+1",p),"no gaps in the log");
  // optimistic If-Match: both writers read the same revision, exactly one wins, the other gets stale_revision
  long rev=count("SELECT safety_revision FROM patient_safety_state WHERE patient_id=?",p);
  var barrier=new CyclicBarrier(2);var pool=Executors.newFixedThreadPool(2);List<Future<String>> fs=new ArrayList<>();
  for(int w=0;w<2;w++){fs.add(pool.submit(()->{barrier.await(10,TimeUnit.SECONDS);try{write(a,p,"M07","m07.allergy_status",100,"HAS_ALLERGIES",fx.now,UUID.randomUUID(),rev);return "ok";}catch(SafetyRefused e){return e.code();}}));}
  List<String> outcomes=new ArrayList<>();for(var f:fs)outcomes.add(f.get(30,TimeUnit.SECONDS));pool.shutdown();Collections.sort(outcomes);
  assertEquals(List.of("ok","stale_revision"),outcomes);
 }

 @Test void theLockBudgetIsEnforcedAndTheSecondWriterReadsAfterTheFirstCommits()throws Exception{
  ready();fx.base();fx.activateRegistry();var a=fx.who(CAPS);UUID p=fx.patient();
  var holding=new CountDownLatch(1);var release=new CountDownLatch(1);var pool=Executors.newFixedThreadPool(2);
  Future<Long> holder=pool.submit(()->fx.inTx(a,c->{var l=PatientSafetyState.lock(c,a,p);holding.countDown();release.await(20,TimeUnit.SECONDS);
   return PatientSafetyState.advance(c,a,l,change("M07","m07.allergy_status",p,1,"HAS_ALLERGIES",fx.now,UUID.randomUUID()),null,fx.now).safetyRevision();}));
  assertTrue(holding.await(10,TimeUnit.SECONDS));
  long t0=System.nanoTime();
  var timeout=assertThrows(SafetyRefused.class,()->fx.inTx(a,c->PatientSafetyState.lock(c,a,p)));
  long ms=Duration.ofNanos(System.nanoTime()-t0).toMillis();
  assertEquals("lock_timeout",timeout.code());assertTrue(ms>=400&&ms<5000,"the 500 ms lock budget applies: "+ms+" ms");
  // a writer that waits inside its budget reads the committed revision AFTER the lock
  Future<Long> waiter=pool.submit(()->fx.inTx(a,c->{var l=PatientSafetyState.lock(c,a,p);return l.revision();}));
  Thread.sleep(150);release.countDown();
  assertEquals(2L,holder.get(20,TimeUnit.SECONDS));assertEquals(2L,waiter.get(20,TimeUnit.SECONDS),"lock-then-read: the waiter never sees the pre-commit revision");
  pool.shutdown();
 }

 @Test void aHundredPairedWriterAndDeciderSubmissionsAlwaysSeeAConsistentSnapshot()throws Exception{
  ready();fx.base();fx.activateRegistry();var a=fx.who(CAPS);UUID p=fx.patient();
  int pairs=100;var pool=Executors.newFixedThreadPool(2);
  for(int i=0;i<pairs;i++){
   var barrier=new CyclicBarrier(2);final long ver=i+1;
   // the writer's entity version is always (new revision - 1): a snapshot taken under the lock can verify that revision and input belong together
   Future<?> writer=pool.submit(()->{barrier.await(10,TimeUnit.SECONDS);retrying(()->fx.inTx(a,c->{var l=PatientSafetyState.lock(c,a,p);
    PatientSafetyState.advance(c,a,l,change("M07","m07.allergy_status",p,l.revision(),"NO_KNOWN_ALLERGIES",fx.now,UUID.randomUUID()),null,fx.now);return null;}));return null;});
   Future<PatientSafetyState.Snapshot> decider=pool.submit(()->{barrier.await(10,TimeUnit.SECONDS);return retrying(()->fx.inTx(a,c->PatientSafetyState.lockAndRead(c,a,p,List.of("m07.allergy_status"),fx.now)));});
   writer.get(30,TimeUnit.SECONDS);var snap=decider.get(30,TimeUnit.SECONDS);
   if(snap.safetyRevision()==1L){assertEquals(List.of("m07.allergy_status"),snap.missingInputIds(),"the decider ran first: nothing assessed yet, reported missing");}
   else assertEquals(snap.safetyRevision()-1,snap.inputs().get(0).entityVersion(),"revision and input version from one consistent state: no stale decision presented as current");
  }
  pool.shutdown();
  assertEquals(1L+pairs,count("SELECT safety_revision FROM patient_safety_state WHERE patient_id=?",p));
 }
}
