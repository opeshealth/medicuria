package org.medicuria.laboratory;

import java.sql.*;
import java.util.*;

/**
 * Copies lab.validatorJobs into the identity database (services/identity/db/picked_jobs_v1.sql), so that ending a job or an account there can say that
 * nobody would be left to validate, and the administrators are told once a day while nobody is. The laboratory keeps the setting; the copy is written
 * again at every round of the sweep and changes nothing when it is the same.
 */
public final class PickedJobsCopy {
 private PickedJobsCopy() { }
 static final String KEY = "lab.validatorJobs";

 /** On a connection to the identity database whose transaction has the grant feed role and the cell set. An identity database without the function is left alone. */
 public static void write(Connection c, UUID cell, UUID facility, List<String> jobs) throws SQLException {
  try (PreparedStatement p = c.prepareStatement("SELECT to_regprocedure('medicuria_identity.note_picked_jobs(uuid,uuid,text,jsonb)') IS NOT NULL"); ResultSet r = p.executeQuery()) {
   if (!r.next() || !r.getBoolean(1)) return;
  }
  try (PreparedStatement p = c.prepareStatement("SELECT set_config('medicuria.facility',?,true)")) { p.setString(1, facility.toString()); p.executeQuery().close(); }
  try (PreparedStatement p = c.prepareStatement("SELECT medicuria_identity.note_picked_jobs(?,?,'LABORATORY',jsonb_build_object(?::text,to_jsonb(?::text[])))")) {
   p.setObject(1, cell); p.setObject(2, facility); p.setString(3, KEY); p.setArray(4, c.createArrayOf("text", jobs.toArray(String[]::new)));
   p.executeQuery().close();
  }
 }
}
