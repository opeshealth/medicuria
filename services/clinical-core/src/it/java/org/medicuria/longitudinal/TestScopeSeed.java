package org.medicuria.longitudinal;

import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.util.UUID;

/** Seeds the hospital and patient rows a provisioned case now needs: V043's worklist row references patient_master_index. Idempotent; synthetic identifiers only. */
public final class TestScopeSeed {
 private TestScopeSeed(){}
 private static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 public static void seed(ClinicalCaseCore.Scope scope){
  UUID cell=UUID.nameUUIDFromBytes(("cell-"+scope.tenant()).getBytes(StandardCharsets.UTF_8));
  try(Connection c=DriverManager.getConnection(System.getenv("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_CC_TEST_ADMIN_USER"),System.getenv("MEDICURIA_CC_TEST_ADMIN_PASSWORD"))){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE') ON CONFLICT DO NOTHING",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE') ON CONFLICT DO NOTHING",scope.tenant(),cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE') ON CONFLICT DO NOTHING",scope.tenant(),cell,scope.facility(),"SEED-"+scope.facility());
   exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1) ON CONFLICT DO NOTHING",scope.tenant(),scope.patient(),scope.facility());
  }catch(SQLException e){throw new IllegalStateException("test seed failed",e);}
 }
}
