package org.medicuria.imaging.api;

import java.sql.*;
import java.util.Optional;
import java.util.UUID;

/** M12 public read for other modules: the version of one imaging request, which a cancellation must name. Runs on the caller's scoped connection. */
public final class ImagingRequestVersions {
 private ImagingRequestVersions(){}
 public static Optional<Integer> of(Connection c,UUID tenant,UUID facility,UUID request)throws SQLException{
  try(PreparedStatement p=c.prepareStatement("SELECT version FROM imaging_requests WHERE tenant_id=? AND facility_id=? AND request_id=?")){
   p.setQueryTimeout(5);p.setObject(1,tenant);p.setObject(2,facility);p.setObject(3,request);
   try(ResultSet r=p.executeQuery()){return r.next()?Optional.of(r.getInt(1)):Optional.empty();}
  }
 }
}
