package org.medicuria.audit;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * The signed-in person's own recent actions (V614 kernel view clinician_own_activity over the command audits the runtime may read). Row level
 * security scopes the tenant and facility; the view keeps only the connection's actor, so nobody reads another person's trail here. Reading one's
 * own trail needs no extra right. Newest first; {@code before} pages back by time. A bad limit is an IllegalArgumentException (400); a database
 * failure is an IllegalStateException (503, fail closed).
 */
public final class OwnActivityJdbc {
 @FunctionalInterface public interface Connections { Connection open() throws SQLException; }
 private final Connections connections;
 public OwnActivityJdbc(Connections connections){this.connections=Objects.requireNonNull(connections);}
 /** The caller's own entries only, newest first, at most 100, older than "before" when it is given. */
 public Map<String,Object> mine(TrustedAccessContext a,Instant before,int limit){
  Objects.requireNonNull(a);
  if(limit<1||limit>100)throw new IllegalArgumentException("limit");
  try(Connection c=connections.open()){
   try{
    List<Map<String,Object>> items=new ArrayList<>();
    try(PreparedStatement s=c.prepareStatement("SELECT entry_id,occurred_at,source,operation,aggregate_type,aggregate_id,patient_id FROM clinician_own_activity WHERE tenant_id=? AND facility_id=? "
      +(before==null?"":"AND occurred_at<? ")+"ORDER BY occurred_at DESC,entry_id DESC LIMIT ?")){
     s.setQueryTimeout(5);int i=1;s.setObject(i++,a.tenantId());s.setObject(i++,a.facilityId());
     if(before!=null)s.setTimestamp(i++,Timestamp.from(before));
     s.setInt(i,limit);
     try(ResultSet r=s.executeQuery()){while(r.next()){
      Map<String,Object> m=new LinkedHashMap<>();Timestamp at=r.getTimestamp(2);
      m.put("entryId",r.getString(1));m.put("occurredAt",at==null?null:at.toInstant().toString());m.put("source",r.getString(3));m.put("operation",r.getString(4));
      m.put("recordType",r.getString(5));m.put("recordId",r.getString(6));m.put("patientId",r.getString(7));
      items.add(m);
     }}
    }
    if(!c.getAutoCommit())c.commit();
    Map<String,Object> out=new LinkedHashMap<>();out.put("items",items);
    out.put("nextBefore",items.size()==limit?items.get(items.size()-1).get("occurredAt"):null);
    return out;
   }catch(SQLException e){if(!c.getAutoCommit())try{c.rollback();}catch(SQLException ignored){}throw e;}
  }catch(SQLException e){throw new IllegalStateException("unavailable");}
 }
}
