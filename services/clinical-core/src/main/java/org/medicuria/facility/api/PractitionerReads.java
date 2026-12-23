package org.medicuria.facility.api;

import java.sql.*;
import java.util.UUID;

/** M04 public read for other modules: the staff register of the facility. Runs on the caller's scoped connection inside its transaction (FORCE RLS applies). */
public final class PractitionerReads {
 private PractitionerReads(){}
 /** This person is in the staff register of the facility in scope. */
 public static boolean registered(Connection c,UUID practitioner)throws SQLException{
  try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM practitioner_registry WHERE practitioner_id=? LIMIT 1")){
   s.setQueryTimeout(5);s.setObject(1,practitioner);
   try(ResultSet r=s.executeQuery()){return r.next();}
  }
 }
}
