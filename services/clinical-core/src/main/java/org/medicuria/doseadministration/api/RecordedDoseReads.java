package org.medicuria.doseadministration.api;

import java.sql.*;
import java.util.*;

/** M09 public read for the nurse handover (M10): which of these doses already have a record (given, refused or not given). Runs on the caller's scoped connection. */
public final class RecordedDoseReads {
 private RecordedDoseReads(){}
 public static Set<UUID> among(Connection c,UUID tenant,UUID facility,Collection<UUID> doses) throws SQLException {
  Set<UUID> out=new HashSet<>();
  if(doses.isEmpty())return out;
  try(PreparedStatement s=c.prepareStatement("SELECT r.dose_id FROM medication_dose_records r WHERE r.tenant_id=? AND r.facility_id=? AND r.dose_id=ANY(?)")){
   s.setQueryTimeout(5);s.setObject(1,tenant);s.setObject(2,facility);s.setArray(3,c.createArrayOf("uuid",doses.toArray()));
   try(ResultSet r=s.executeQuery()){while(r.next())out.add(r.getObject(1,UUID.class));}
  }
  return out;
 }
}
