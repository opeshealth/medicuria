package org.medicuria.triage;

import java.sql.*;
import java.util.*;

/**
 * Installs and verifies backend-derived patient scope inside the caller's SQL transaction.
 * Reference code: nothing in the running service calls it. Triage cases are stored by TriageJdbcPersistence.
 */
public final class TriageJdbcScope {
 private TriageJdbcScope(){}
 public record Scope(UUID tenant,UUID facility,UUID patient,UUID actor){
  public Scope{if(tenant==null||facility==null||patient==null||actor==null)throw new IllegalArgumentException("missing triage scope");}
 }
 public static final String SQL="SELECT set_config('app.tenant_id', ?, true), set_config('app.facility_id', ?, true), set_config('app.patient_id', ?, true), set_config('app.actor_id', ?, true)";
 /** Sets tenant, facility, patient and person for this transaction and checks that the database took them. */
 /** Who asks (hospital, facility, person) for this transaction, for work on several patients of the facility. Row-level security reads these values. */
 static void bind(Connection c,org.medicuria.security.TrustedAccessContext a)throws SQLException {
  if(c==null||a==null||c.getAutoCommit())throw new SQLException("transactional scope required","42501");
  try(PreparedStatement s=c.prepareStatement("SELECT set_config('app.tenant_id', ?, true), set_config('app.facility_id', ?, true), set_config('app.actor_id', ?, true)")){
   s.setString(1,a.tenantId().toString());s.setString(2,a.facilityId().toString());s.setString(3,a.actorId().toString());
   try(ResultSet rs=s.executeQuery()){if(!rs.next())throw new SQLException("scope echo unavailable","42501");}
  }
 }
 public static void install(Connection c,Scope scope)throws SQLException {
  if(c==null||scope==null||c.getAutoCommit())throw new SQLException("transactional scope required","42501");
  UUID[] ids={scope.tenant(),scope.facility(),scope.patient(),scope.actor()};
  try(PreparedStatement s=c.prepareStatement(SQL)){
   for(int i=0;i<ids.length;i++)s.setString(i+1,ids[i].toString());
   try(ResultSet rs=s.executeQuery()){
    if(!rs.next())throw new SQLException("scope echo unavailable","42501");
    for(int i=0;i<ids.length;i++)if(!ids[i].toString().equals(rs.getString(i+1)))throw new SQLException("scope echo mismatch","42501");
    if(rs.next())throw new SQLException("ambiguous scope echo","42501");
   }
  }
 }
}
