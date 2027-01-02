package org.medicuria.registration;

import java.sql.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.longitudinal.ClinicalCaseCore;
import org.medicuria.longitudinal.TestScopeSeed;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/**
 * A registration brought over from the former system says so itself (V1698/R1698), on real PostgreSQL 18.6: both columns or neither, loaded after it was
 * recorded, and never written through the restricted runtime role. Synthetic data only.
 */
final class ImportedRegistrationAuditPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private static long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private final ClinicalCaseCore.Scope scope=new ClinicalCaseCore.Scope(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID());
 private final UUID actor=UUID.randomUUID();
 private static final String ROW="INSERT INTO patient_registration_audit(tenant_id,facility_id,event_id,actor_id,patient_id,correlation_id,recorded_at,operation,imported_from,imported_at) "
   +"VALUES (?,?,?,?,?,?,?::timestamptz,'patient:register:provisional',?,?::timestamptz)";
 private void insert(Connection c,String recorded,String from,String at)throws SQLException{exec(c,ROW,scope.tenant(),scope.facility(),UUID.randomUUID(),actor,scope.patient(),UUID.randomUUID(),recorded,from,at);}
 private Connection asService()throws SQLException{
  Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,new TrustedAccessContext(scope.tenant(),scope.facility(),actor,Set.of("patient:register"),Set.of(scope.patient())));return c;
 }
 private long rows(String which)throws SQLException{return count("SELECT count(*) FROM patient_registration_audit WHERE actor_id=? AND "+which,actor);}

 @BeforeEach void up()throws Exception{ready();TestScopeSeed.seed(scope);}

 @Test void theServiceWritesAnOrdinaryRegistrationAndNeverAnImportedOne()throws Exception{
  try(Connection c=asService()){insert(c,"2026-03-01T09:00:00Z",null,null);c.commit();}
  assertEquals(1L,rows("imported_from IS NULL AND imported_at IS NULL"));
  for(String[] v:new String[][]{{"synthetic-export","2026-12-22T09:00:00Z"},{"synthetic-export",null},{null,"2026-12-22T09:00:00Z"}})
   try(Connection c=asService()){assertEquals("42501",assertThrows(SQLException.class,()->insert(c,"2026-03-01T09:00:00Z",v[0],v[1])).getSQLState(),Arrays.toString(v));}
  assertEquals(1L,rows("true"));
 }
 @Test void theLoaderFillsBothAndTheDaysAreInOrder()throws Exception{
  try(Connection c=admin()){
   insert(c,"2024-03-01T09:00:00Z","synthetic-export","2026-12-22T09:00:00Z");
   for(String[] v:new String[][]{{"synthetic-export",null},{null,"2026-12-22T09:00:00Z"},{" ","2026-12-22T09:00:00Z"},{"synthetic-export","2024-03-01T09:00:00Z"},{"synthetic-export","2024-02-01T09:00:00Z"}})
    assertEquals("23514",assertThrows(SQLException.class,()->insert(c,"2024-03-01T09:00:00Z",v[0],v[1])).getSQLState(),Arrays.toString(v));
  }
  assertEquals(1L,rows("imported_from='synthetic-export' AND imported_at>recorded_at"));
 }
}
