package org.medicuria.persistence;

import java.nio.file.*;
import java.sql.*;
import java.util.*;
import org.junit.jupiter.api.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

/**
 * R499 on PostgreSQL 18.6 with the restricted runtime role: the patient-read audit (clinical_read_audit, V004) accepts the insert of AuditWriteJdbc for the
 * tenant, facility and actor the transaction is bound to, and nothing else. Each test migrates its own disposable database. Synthetic data only.
 */
final class ClinicalReadAuditRuntimeScopePgIntegrationTest {
 private static final String FOREIGN_KEY="23503",REFUSED="42501";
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
  String name="read_audit_"+UUID.randomUUID().toString().replace("-","").substring(0,12);
  try(Connection c=server()){exec(c,"CREATE DATABASE "+name);}
  database=name;
  try(Connection c=admin();Statement s=c.createStatement()){
   for(String dir:List.of("db/migration","db/runtime-authority"))try(var files=Files.list(Path.of(dir))){
    for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted(java.util.Comparator.comparingInt((Path p)->Integer.parseInt(p.getFileName().toString().replaceFirst("^[A-Za-z](\\d+)__.*$","$1")))).toList())s.execute(Files.readString(f));
   }
   // Safe to apply again.
   s.execute(Files.readString(Path.of("db/runtime-authority/R499__clinical_read_audit_runtime_scope.sql")));
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,'AUD','ACTIVE')",tenant,cell,fac);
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
 /** The audit row of AuditWriteJdbc for a patient that does not exist: past row security it can only fail on the patient foreign key. */
 private String insertState(UUID boundTenant,UUID boundFacility,UUID boundActor)throws SQLException{
  try(Connection c=runtime(boundTenant,boundFacility,boundActor)){
   AuditWriteJdbc.insert(c,new ClinicalAuditEntry(UUID.randomUUID(),UUID.randomUUID(),actor,tenant,fac,UUID.randomUUID(),"patient:read",java.time.Instant.now()));
   c.rollback();return "00000";
  }catch(SQLException e){return e.getSQLState();}
 }

 @Test void theBoundRuntimeTransactionPassesRowSecurityAndReachesTheForeignKey()throws Exception{
  assertEquals(FOREIGN_KEY,insertState(tenant,fac,actor),"the grant and the policy let the row through; only the unknown patient stops it");
 }
 @Test void theDatabaseKnowsTheSameKindsOfRecordAsTheServiceAndTheDeathRecordsFollowRowSecurity()throws Exception{
  UUID patient=UUID.randomUUID();
  try(Connection c=admin()){exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,patient,fac);}
  var reader=new org.medicuria.security.TrustedAccessContext(tenant,fac,actor,Set.of(),Set.of());
  try(Connection c=runtime(tenant,fac,actor)){
   for(String operation:ClinicalAuditEntry.OPERATIONS)RecordReadAudit.write(c,reader,patient,operation);
   c.commit();
  }
  assertEquals(ClinicalAuditEntry.OPERATIONS.size(),count("SELECT count(DISTINCT operation) FROM clinical_read_audit WHERE patient_id='"+patient+"'"));
  assertThrows(IllegalArgumentException.class,()->new ClinicalAuditEntry(UUID.randomUUID(),UUID.randomUUID(),actor,tenant,fac,patient,"anything:read",java.time.Instant.now()));
  assertEquals(1,count("SELECT count(*) FROM pg_class WHERE oid='public.death_confirmations'::regclass AND relrowsecurity AND relforcerowsecurity"));
 }
 @Test void aRowForAnotherTenantFacilityOrActorIsRefused()throws Exception{
  assertEquals(REFUSED,insertState(UUID.randomUUID(),fac,actor));
  assertEquals(REFUSED,insertState(tenant,UUID.randomUUID(),actor));
  assertEquals(REFUSED,insertState(tenant,fac,UUID.randomUUID()),"nobody writes an audit row in another person's name");
 }
 @Test void theRuntimeCannotReadChangeOrDeleteTheAudit()throws Exception{
  for(String sql:List.of("SELECT count(*) FROM clinical_read_audit","UPDATE clinical_read_audit SET occurred_at=now()","DELETE FROM clinical_read_audit")){
   try(Connection c=runtime(tenant,fac,actor);Statement s=c.createStatement()){
    assertEquals(REFUSED,assertThrows(SQLException.class,()->s.execute(sql),sql).getSQLState(),sql);
   }
  }
 }
 @Test void rowSecurityStaysForcedWithOneInsertPolicyForTheRuntimeOnly()throws Exception{
  assertEquals(1,count("SELECT count(*) FROM pg_class WHERE oid='public.clinical_read_audit'::regclass AND relrowsecurity AND relforcerowsecurity"));
  assertEquals(1,count("SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='clinical_read_audit' AND permissive='PERMISSIVE'"));
  // R1453 only narrows: the director's reading is refused while the hospital has not opened it.
  assertEquals(1,count("SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='clinical_read_audit' AND permissive='RESTRICTIVE' AND policyname='clinical_read_audit_director'"));
  assertEquals(1,count("SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='clinical_read_audit' AND permissive='RESTRICTIVE'"));
  assertEquals(1,count("SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='clinical_read_audit' AND permissive='PERMISSIVE' AND cmd='INSERT' AND roles='{medicuria_clinical_runtime}'::name[]"));
  assertEquals(1,count("SELECT count(*) FROM information_schema.role_table_grants WHERE table_schema='public' AND table_name='clinical_read_audit' AND grantee<>(SELECT tableowner FROM pg_tables WHERE schemaname='public' AND tablename='clinical_read_audit')"));
  assertEquals(1,count("SELECT count(*) FROM information_schema.role_table_grants WHERE table_schema='public' AND table_name='clinical_read_audit' AND grantee='medicuria_clinical_runtime' AND privilege_type='INSERT'"));
 }
}
