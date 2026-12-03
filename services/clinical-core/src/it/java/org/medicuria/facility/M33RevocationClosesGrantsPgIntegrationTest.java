package org.medicuria.facility;

import java.nio.file.*;
import java.sql.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** V208 + R208 on a REAL PostgreSQL 18.6: an M33 revocation, applied by the grant-sync lane, closes ward and professional grants of that person only. */
final class M33RevocationClosesGrantsPgIntegrationTest {
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.execute();}}
 private static long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID(),ward=UUID.randomUUID(),ward2=UUID.randomUUID();
 private final UUID nurse=UUID.randomUUID(),colleague=UUID.randomUUID(),decider=UUID.randomUUID();

 /** The deployment provisions the lane role before R208. A database migrated before the role existed gets the overlay applied here once. */
 private static synchronized void lane()throws Exception{
  try(Connection c=admin()){
   try(ResultSet r=c.createStatement().executeQuery("SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_grant_sync'")){if(!r.next())c.createStatement().execute("CREATE ROLE medicuria_clinical_grant_sync NOLOGIN NOINHERIT");}
   try(ResultSet r=c.createStatement().executeQuery("SELECT 1 FROM pg_policies WHERE policyname='m33_sync_ward_select'")){
    if(!r.next())c.createStatement().execute(Files.readString(Path.of("db/runtime-authority/R208__m33_clinical_grant_sync_scope.sql")));
   }
  }
 }
 private void seed()throws Exception{
  Assumptions.assumeTrue("1".equals(env("MEDICURIA_CC_PG_TEST")));lane();
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   for(UUID f:List.of(fac,fac2))exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,f,"G-"+f);
   for(Object[] w:new Object[][]{{fac,ward},{fac2,ward2}})exec(c,"INSERT INTO ward_units(tenant_id,facility_id,ward_id,ward_code,ward_name,status,revision,created_at) VALUES(?,?,?,?,'Synthetic ward','ACTIVE',1,now())",tenant,w[0],w[1],"W"+UUID.randomUUID().toString().substring(0,6).toUpperCase());
   for(Object[] g:new Object[][]{{fac,ward,nurse},{fac,ward,colleague},{fac2,ward2,nurse}})
    exec(c,"INSERT INTO ward_staff_grants(tenant_id,facility_id,grant_id,ward_id,staff_id,privilege,granted_by,granted_at) VALUES(?,?,?,?,?,'ADMIT',?,now()-interval '1 day')",tenant,g[0],UUID.randomUUID(),g[1],g[2],decider);
   for(UUID p:List.of(nurse,colleague))
    exec(c,"INSERT INTO professional_authority_grants(tenant_id,facility_id,grant_id,command_id,practitioner_id,privilege_code,evidence_ref,valid_from,granted_by,granted_at) VALUES(?,?,?,?,?,'SYNTHETIC_SIGN','SYNTHETIC-EVIDENCE-0001',now()-interval '1 day',?,now()-interval '1 day')",tenant,fac,UUID.randomUUID(),UUID.randomUUID(),p,decider);
  }
 }
 private int close(UUID facility,UUID actor)throws SQLException{
  try(Connection c=admin()){
   c.setAutoCommit(false);
   try(Statement s=c.createStatement()){s.execute("SET LOCAL ROLE medicuria_clinical_grant_sync");}
   exec(c,"SELECT set_config('app.facility_id',?,true)",facility.toString());
   try(PreparedStatement s=c.prepareStatement("SELECT close_clinical_grants_after_m33_revocation(?,?,?,now())")){s.setObject(1,facility);s.setObject(2,actor);s.setObject(3,decider);
    try(ResultSet r=s.executeQuery()){r.next();int n=r.getInt(1);c.commit();return n;}}
  }
 }

 @Test void aRevocationClosesThePersonsWardAndAuthorityGrantsInItsFacilityOnly()throws Exception{
  seed();
  assertEquals(2,close(fac,nurse),"one ward grant and one authority grant");
  assertEquals(0,close(fac,nurse),"a repeated pass changes nothing");
  assertEquals(1,count("SELECT count(*) FROM ward_staff_grants WHERE staff_id=? AND facility_id=? AND revoked_by=? AND revoked_at IS NOT NULL",nurse,fac,decider));
  assertEquals(1,count("SELECT count(*) FROM professional_authority_grants WHERE practitioner_id=? AND revoke_reason='M33_GRANT_REVOKED'",nurse));
  assertEquals(0,count("SELECT count(*) FROM ward_staff_grants WHERE staff_id=? AND revoked_at IS NOT NULL",colleague),"a colleague keeps every grant");
  assertEquals(0,count("SELECT count(*) FROM professional_authority_grants WHERE practitioner_id=? AND revoked_at IS NOT NULL",colleague));
  assertEquals(1,count("SELECT count(*) FROM ward_staff_grants WHERE staff_id=? AND facility_id=? AND revoked_at IS NULL",nurse,fac2),"another facility is closed only by its own feed row");
  try(Connection c=admin()){
   c.setAutoCommit(false);
   try(Statement s=c.createStatement()){s.execute("SET LOCAL ROLE medicuria_clinical_grant_sync");}
   exec(c,"SELECT set_config('app.facility_id',?,true)",fac.toString());
   assertEquals("42501",assertThrows(SQLException.class,()->exec(c,"INSERT INTO ward_staff_grants(tenant_id,facility_id,grant_id,ward_id,staff_id,privilege,granted_by,granted_at) VALUES(?,?,?,?,?,'ADMIT',?,now())",tenant,fac,UUID.randomUUID(),ward,nurse,decider)).getSQLState(),"the lane can never grant");
   c.rollback();
  }
 }
}
