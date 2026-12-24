package org.medicuria.nursing.api;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/** M10 public read: when a check of the shared ward round was last recorded for these visits. Times only, never an answer. Runs on the caller's scoped connection (FORCE RLS applies). */
public final class WardCheckTimes {
 private WardCheckTimes(){}
 public static Map<UUID,Instant> last(Connection c,TrustedAccessContext a,Collection<UUID> encounters)throws SQLException{
  Map<UUID,Instant> out=new HashMap<>();
  if(encounters.isEmpty())return out;
  try(PreparedStatement p=c.prepareStatement("SELECT encounter_id,max(recorded_at) FROM nursing_ward_check_entries WHERE tenant_id=? AND facility_id=? AND encounter_id=ANY(?) GROUP BY encounter_id")){
   p.setQueryTimeout(5);p.setObject(1,a.tenantId());p.setObject(2,a.facilityId());p.setArray(3,c.createArrayOf("uuid",new HashSet<>(encounters).toArray()));
   try(ResultSet r=p.executeQuery()){while(r.next())out.put(r.getObject(1,UUID.class),r.getTimestamp(2).toInstant());}
  }
  return out;
 }
}
