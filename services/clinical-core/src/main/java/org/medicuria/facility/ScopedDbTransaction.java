package org.medicuria.facility;
import org.medicuria.security.TrustedAccessContext;
import java.sql.*;import java.util.*;
/**
 * Tells the database who is asking: tenant, facility and actor for this transaction only. Row-level security reads these three values, so every query of
 * the clinical modules depends on this call. The values come from the verified sign-in, never from a request header.
 */
public final class ScopedDbTransaction {
 private ScopedDbTransaction(){}
 /** Refuses a connection that commits by itself or is read-only: without an open transaction the values would be gone before the first query. */
 public static void bind(Connection connection,TrustedAccessContext actor) throws SQLException {
  if(connection==null||actor==null||connection.getAutoCommit()||connection.isReadOnly())throw new SQLException("Explicit writable trusted transaction required");
  try(PreparedStatement p=connection.prepareStatement("SELECT set_config('app.tenant_id', ?, true), set_config('app.facility_id', ?, true), set_config('app.actor_id', ?, true)")){
   p.setString(1,actor.tenantId().toString());p.setString(2,actor.facilityId().toString());p.setString(3,actor.actorId().toString());p.setQueryTimeout(5);
   try(ResultSet r=p.executeQuery()){if(!r.next())throw new SQLException("Missing scope confirmation");}
  }
 }
}
