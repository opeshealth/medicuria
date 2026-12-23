package org.medicuria.laboratory.api;

import java.sql.*;
import java.util.*;

/**
 * M11 public read for the end of a consultation (M03): which critical results of one patient are still open. Runs on the caller's scoped
 * connection, so FORCE RLS limits it to that tenant and facility. Identifiers only: no value, test or name. It changes nothing; a result is
 * acknowledged in the laboratory module alone.
 */
public final class LabCriticalReads {
 private LabCriticalReads(){}

 /** The patient's critical results that are still open, and those among {@code named} that belong to this patient whatever their state. Oldest first. */
 public static List<UUID> ofPatient(Connection c,UUID patient,Collection<UUID> named)throws SQLException{
  try(PreparedStatement p=c.prepareStatement("SELECT result_id FROM lab_critical_notifications WHERE patient_id=? AND (status='OPEN' OR result_id=ANY(?)) GROUP BY result_id ORDER BY min(created_at),result_id")){
   p.setQueryTimeout(5);p.setObject(1,patient);p.setArray(2,c.createArrayOf("uuid",named.toArray()));
   List<UUID> out=new ArrayList<>();
   try(ResultSet r=p.executeQuery()){while(r.next())out.add(r.getObject(1,UUID.class));}
   return out;
  }
 }
}
