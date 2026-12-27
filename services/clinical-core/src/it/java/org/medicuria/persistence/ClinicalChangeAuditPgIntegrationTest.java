package org.medicuria.persistence;

import java.nio.file.*;
import java.sql.*;
import java.util.*;
import org.junit.jupiter.api.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

/**
 * V1280 on PostgreSQL 18.6 with the restricted runtime role: a change of a ward, reception or settings record writes its row of safety_command_audit in the
 * same transaction, and the triage audit takes only rows of a real triage event. Each test migrates its own disposable database. Synthetic data only.
 */
final class ClinicalChangeAuditPgIntegrationTest {
 private static final String CHECK="23514",REFUSED="42501";
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),actor=UUID.randomUUID();
 private String database;

 private static String env(String k){return System.getenv(k);}
 private static String in(String url,String db){return url.replaceFirst("/[A-Za-z0-9_-]+$","/"+db);}
 private static Connection server()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private Connection admin()throws SQLException{return DriverManager.getConnection(in(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),database),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.execute();}}
 private long count(String sql)throws SQLException{try(Connection c=admin();Statement s=c.createStatement();ResultSet r=s.executeQuery(sql)){r.next();return r.getLong(1);}}

 @BeforeEach void migrate()throws Exception{
  assumeTrue("1".equals(env("MEDICURIA_CC_PG_TEST")));
  String name="change_audit_"+UUID.randomUUID().toString().replace("-","").substring(0,12);
  try(Connection c=server()){exec(c,"CREATE DATABASE "+name);}
  database=name;
  try(Connection c=admin();Statement s=c.createStatement()){
   for(String dir:List.of("db/migration","db/runtime-authority"))try(var files=Files.list(Path.of(dir))){
    for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted(java.util.Comparator.comparingInt((Path p)->Integer.parseInt(p.getFileName().toString().replaceFirst("^[A-Za-z](\\d+)__.*$","$1")))).toList())s.execute(Files.readString(f));
   }
   // Safe to apply again.
   s.execute(Files.readString(Path.of("db/runtime-authority/R1280__triage_command_audit_runtime_scope.sql")));
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,'CHG','ACTIVE')",tenant,cell,fac);
  }
 }
 @AfterEach void drop()throws Exception{
  if(database!=null)try(Connection c=server()){exec(c,"DROP DATABASE "+database+" WITH (FORCE)");}
 }

 /** The restricted runtime login, in a transaction bound the way the production root binds it. */
 private Connection runtime(UUID boundTenant,UUID boundFacility,UUID boundActor)throws SQLException{
  Connection c=DriverManager.getConnection(in(env("MEDICURIA_CC_TEST_JDBC_URL"),database),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));
  c.setAutoCommit(false);
  exec(c,"SELECT set_config('app.tenant_id',?,true),set_config('app.facility_id',?,true),set_config('app.actor_id',?,true)",
   boundTenant.toString(),boundFacility.toString(),boundActor.toString());
  return c;
 }
 private void dayStep(Connection c,UUID command,String time)throws SQLException{
  exec(c,"INSERT INTO patient_reception_day_steps(tenant_id,facility_id,step_id,command_id,actor_id,work_date,step_time,step_en,step_fr,settings_version,done_at) VALUES(?,?,?,?,?,DATE '2026-12-23','"+time+"','Open the desk','Ouvrir le guichet',0,now())",
   tenant,fac,UUID.randomUUID(),command,actor);
 }
 @Test void aChangeWritesItsAuditRowInTheSameTransaction()throws Exception{
  UUID saved=UUID.randomUUID(),undone=UUID.randomUUID();
  try(Connection c=runtime(tenant,fac,actor)){dayStep(c,saved,"08:00");c.commit();}
  try(Connection c=runtime(tenant,fac,actor)){dayStep(c,undone,"09:00");c.rollback();}
  assertEquals(1,count("SELECT count(*) FROM safety_command_audit WHERE command_id='"+saved+"' AND actor_id='"+actor+"' AND module='M01' AND operation='reception.day_step_done' AND outcome='OK' AND patient_id IS NULL"));
  assertEquals(0,count("SELECT count(*) FROM safety_command_audit WHERE command_id='"+undone+"'"),"no change, no row");
 }
 @Test void thePatientAndTheNewStateAreNamedAndNothingElse()throws Exception{
  UUID patient=UUID.randomUUID();
  try(Connection c=admin()){exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,patient,fac);
   // A maintenance connection is bound to nobody: the row names the person the record names.
   exec(c,"INSERT INTO patient_death_marks(tenant_id,facility_id,patient_id,revision,state,source,source_id,reason,occurred_at,recorded_by,recorded_at) VALUES(?,?,?,1,'DECEASED','RECORDS',?,'Synthetic reason',now(),?,now())",
    tenant,fac,patient,UUID.randomUUID(),actor);
  }
  assertEquals(1,count("SELECT count(*) FROM safety_command_audit WHERE patient_id='"+patient+"' AND actor_id='"+actor+"' AND operation='patient.death_mark_deceased' AND detail_code IS NULL"));
 }
 /** 30 of V1280, one of V1450 (a hand-off told another way), one of V1507 (the hospital's own witness list) and eight of V1590: the wish to switch a
  *  protected rule off, and seven decisions that one person may take alone where the hospital chose so. */
 @Test void everyTableOfTheMigrationHasItsTrigger()throws Exception{
  assertEquals(1,count("SELECT count(*) FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid WHERE p.proname='clinical_change_audited' AND t.tgrelid='public.clinical_outbox_told_another_way'::regclass AND t.tgenabled='O'"));
  assertEquals(1,count("SELECT count(*) FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid WHERE p.proname='clinical_change_audited' AND t.tgrelid='public.medication_witness_lists'::regclass AND t.tgenabled='O'"));
  for(String added:List.of("clinical_workflow_rule_off_requests/y_command_audit_added","patient_unmerge_requests/y_one_person_decided_by","patient_reversal_items/y_one_person_decided_by",
    "patient_attribute_codes/y_one_person_decided_by","patient_attribute_codes/y_one_person_retired_by","imaging_patient_identifiers/y_one_person_approved_by",
    "observation_quarantine/y_one_person_resolved_by","practitioner_credentials/y_one_person_verified_by")){
   String[] t=added.split("/");
   assertEquals(1,count("SELECT count(*) FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid WHERE p.proname='clinical_change_audited' AND t.tgrelid='public."+t[0]+"'::regclass AND t.tgname='"+t[1]+"' AND t.tgenabled='O'"),added);
  }
  assertEquals(40,count("SELECT count(*) FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid WHERE p.proname='clinical_change_audited' AND NOT t.tgisinternal AND t.tgenabled='O'"));
 }
 @Test void theTriageAuditTakesOnlyRowsOfARealEventAndIsNeverChangedOrRead()throws Exception{
  UUID patient=UUID.randomUUID();
  String insert="INSERT INTO triage_command_audit(tenant_id,facility_id,audit_id,patient_id,case_id,revision,command_id,actor_id,operation,event_digest) VALUES(?,?,?,?,?,1,?,?,'triage.arrival',repeat('a',64))";
  try(Connection c=runtime(tenant,fac,actor)){
   exec(c,"SELECT set_config('app.patient_id',?,true)",patient.toString());
   assertEquals(CHECK,assertThrows(SQLException.class,()->exec(c,insert,tenant,fac,UUID.randomUUID(),patient,UUID.randomUUID(),UUID.randomUUID(),actor)).getSQLState(),"no such event");
  }
  for(String sql:List.of("SELECT count(*) FROM triage_command_audit","UPDATE triage_command_audit SET revision=2","DELETE FROM triage_command_audit"))
   try(Connection c=runtime(tenant,fac,actor)){assertEquals(REFUSED,assertThrows(SQLException.class,()->exec(c,sql),sql).getSQLState(),sql);}
  assertEquals(1,count("SELECT count(*) FROM pg_class WHERE oid='public.triage_command_audit'::regclass AND relrowsecurity AND relforcerowsecurity"));
 }
}
