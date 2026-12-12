package org.medicuria.workflowrules;

import static org.junit.jupiter.api.Assertions.*;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.security.TrustedAccessContext;

/**
 * Hospital workflow rules (V504/R504) on PostgreSQL 18.6 with the restricted runtime role and FORCE row level security: every triage blocker is a
 * facility setting, append-only and versioned, scoped to the caller's facility. Synthetic identifiers only.
 */
final class WorkflowRulesPgIntegrationTest {
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID(),admin=UUID.randomUUID();
 static boolean enabled(){return "1".equals(System.getenv("MEDICURIA_CC_PG_TEST"));}
 static Connection owner()throws SQLException{return DriverManager.getConnection(System.getenv("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_CC_TEST_ADMIN_USER"),System.getenv("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 static Connection runtime()throws SQLException{return DriverManager.getConnection(System.getenv("MEDICURIA_CC_TEST_JDBC_URL"),System.getenv("MEDICURIA_CC_TEST_DB_USER"),System.getenv("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 static void exec(Connection c,String sql,Object... a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private void seed()throws SQLException{
  try(Connection c=owner()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"WR1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"WR2-"+fac2);
  }
 }
 private TrustedAccessContext ctx(UUID facility,UUID actor,String... caps){return new TrustedAccessContext(tenant,facility,actor,Set.of(caps),Set.of());}
 /** A runtime-role connection scoped as the actor, in a transaction the caller commits. */
 private Connection scoped(TrustedAccessContext a)throws SQLException{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;}
 private WorkflowRules.Outcome change(TrustedAccessContext a,UUID command,WorkflowRule rule,Long seen,boolean on)throws SQLException{
  try(Connection c=scoped(a)){var o=WorkflowRules.change(c,a,command,rule.key(),seen,on,"HOSPITAL_CHOICE",Instant.now());c.commit();return o;}
 }
 private boolean on(TrustedAccessContext a,WorkflowRule rule)throws SQLException{try(Connection c=scoped(a)){return WorkflowRules.on(c,a,rule);}}
 private static String refused(Executable e){try{e.run();}catch(WorkflowRules.Refused r){return r.code();}catch(Exception other){throw new AssertionError(other);}throw new AssertionError("expected a refusal");}
 @FunctionalInterface interface Executable{void run()throws Exception;}

 @Test void theJavaRulesAndTheDatabaseCatalogueAreTheSame()throws Exception{
  Assumptions.assumeTrue(enabled());
  Map<String,Boolean> sql=new TreeMap<>();
  try(Connection c=owner();Statement s=c.createStatement();ResultSet r=s.executeQuery("SELECT rule_key,default_on FROM clinical_workflow_rule_catalogue()")){while(r.next())sql.put(r.getString(1),r.getBoolean(2));}
  Map<String,Boolean> java=new TreeMap<>();
  for(WorkflowRule r:WorkflowRule.values())java.put(r.key(),r.defaultOn());
  assertEquals(java,sql,"WorkflowRule and clinical_workflow_rule_catalogue() must list the same rules with the same defaults");
 }

 @Test void eachRuleIsAVersionedFacilitySettingTheAdministratorChanges()throws Exception{
  Assumptions.assumeTrue(enabled());
  seed();
  var a=ctx(fac,admin,WorkflowRules.CHANGE);
  // Without a saved row every rule has its catalogue default.
  for(WorkflowRule r:WorkflowRule.values())assertEquals(r.defaultOn(),on(a,r),r.key());
  try(Connection c=scoped(a)){
   var view=WorkflowRules.view(c,a);
   assertEquals(WorkflowRule.values().length,((List<?>)view.get("rules")).size());
   assertEquals(Boolean.TRUE,view.get(WorkflowRule.TRIAGE_PAYMENT_BEFORE_CONSULTATION.key().replace('.','_')),"each value is also under its key with _ for ., as the settings screen reads it");
  }

  // The administrator switches payment-before-consultation off: version 1, applied to the next read at once.
  UUID cmd=UUID.randomUUID();
  var first=change(a,cmd,WorkflowRule.TRIAGE_PAYMENT_BEFORE_CONSULTATION,0L,false);
  assertFalse(first.replayed());assertEquals(1,first.version());
  assertFalse(on(a,WorkflowRule.TRIAGE_PAYMENT_BEFORE_CONSULTATION));
  assertTrue(on(a,WorkflowRule.TRIAGE_FIRST_LOOK_BEFORE_CALL),"other rules keep their value");
  // The same command again is a replay; with another value it is refused.
  assertTrue(change(a,cmd,WorkflowRule.TRIAGE_PAYMENT_BEFORE_CONSULTATION,0L,false).replayed());
  assertEquals("command_id_reused",refused(()->change(a,cmd,WorkflowRule.TRIAGE_PAYMENT_BEFORE_CONSULTATION,0L,true)));
  // A change made from an old screen is refused instead of overwriting the newer one.
  assertEquals("stale_revision",refused(()->change(a,UUID.randomUUID(),WorkflowRule.TRIAGE_PAYMENT_BEFORE_CONSULTATION,0L,true)));
  assertEquals(2,change(a,UUID.randomUUID(),WorkflowRule.TRIAGE_PAYMENT_BEFORE_CONSULTATION,1L,true).version());
  assertTrue(on(a,WorkflowRule.TRIAGE_PAYMENT_BEFORE_CONSULTATION));
  // Only the holder of clinical:workflow_rules may read or change them; an unknown rule is not found.
  var nurse=ctx(fac,UUID.randomUUID(),"triage:queue");
  assertEquals("permission_denied",refused(()->change(nurse,UUID.randomUUID(),WorkflowRule.TRIAGE_FIRST_LOOK_BEFORE_CALL,null,false)));
  assertEquals("permission_denied",refused(()->{try(Connection c=scoped(nurse)){WorkflowRules.view(c,nurse);}}));
  assertEquals("not_found",refused(()->{try(Connection c=scoped(a)){WorkflowRules.change(c,a,UUID.randomUUID(),"triage.no_such_rule",null,false,"HOSPITAL_CHOICE",Instant.now());}}));
  assertEquals("invalid_settings",refused(()->{try(Connection c=scoped(a)){WorkflowRules.change(c,a,UUID.randomUUID(),WorkflowRule.TRIAGE_FIRST_LOOK_BEFORE_CALL.key(),null,false,"bad reason",Instant.now());}}));

  // Another facility of the same hospital group keeps its own rules.
  var other=ctx(fac2,UUID.randomUUID(),WorkflowRules.CHANGE);
  change(other,UUID.randomUUID(),WorkflowRule.TRIAGE_FIRST_LOOK_BEFORE_CALL,0L,false);
  assertFalse(on(other,WorkflowRule.TRIAGE_FIRST_LOOK_BEFORE_CALL));
  assertTrue(on(a,WorkflowRule.TRIAGE_FIRST_LOOK_BEFORE_CALL),"a rule changed at another facility does not apply here");
 }

 @Test void theDatabaseKeepsTheRulesAppendOnlyScopedAndKnown()throws Exception{
  Assumptions.assumeTrue(enabled());
  seed();
  var a=ctx(fac,admin,WorkflowRules.CHANGE);
  change(a,UUID.randomUUID(),WorkflowRule.TRIAGE_SIGNED_ASSESSMENT_BEFORE_CONSULTATION,0L,false);
  // The runtime role sees only its own facility's rows (FORCE row level security).
  var other=ctx(fac2,UUID.randomUUID(),WorkflowRules.CHANGE);
  try(Connection c=scoped(other);Statement s=c.createStatement();ResultSet r=s.executeQuery("SELECT count(*) FROM clinical_workflow_rules")){r.next();assertEquals(0,r.getLong(1));}
  // It cannot write a rule for another facility, nor in someone else's name.
  try(Connection c=scoped(a)){
   assertThrows(SQLException.class,()->exec(c,"INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,?,9,gen_random_uuid(),false,'HOSPITAL_CHOICE',?,now())",
    tenant,fac2,WorkflowRule.TRIAGE_FIRST_LOOK_BEFORE_CALL.key(),admin));
  }
  try(Connection c=scoped(a)){
   assertThrows(SQLException.class,()->exec(c,"INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,?,9,gen_random_uuid(),false,'HOSPITAL_CHOICE',?,now())",
    tenant,fac,WorkflowRule.TRIAGE_FIRST_LOOK_BEFORE_CALL.key(),UUID.randomUUID()));
  }
  // Nobody, not even the table owner, edits or deletes a past version; an unknown rule is refused, never stored.
  try(Connection c=owner()){
   assertThrows(SQLException.class,()->exec(c,"UPDATE clinical_workflow_rules SET enabled=true WHERE tenant_id=?",tenant));
   assertThrows(SQLException.class,()->exec(c,"DELETE FROM clinical_workflow_rules WHERE tenant_id=?",tenant));
   assertThrows(SQLException.class,()->exec(c,"INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,'triage.no_such_rule',1,gen_random_uuid(),false,'HOSPITAL_CHOICE',gen_random_uuid(),now())",tenant,fac));
  }
  // Asking for an unknown rule is an error, never a silent default that could switch a check off.
  try(Connection c=scoped(a);PreparedStatement s=c.prepareStatement("SELECT clinical_workflow_rule_on(?,?,'triage.no_such_rule')")){
   s.setObject(1,tenant);s.setObject(2,fac);
   assertThrows(SQLException.class,s::executeQuery);
  }
 }
}
