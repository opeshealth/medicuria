package org.medicuria.registration.api;

import java.sql.*;
import java.util.UUID;

/**
 * M01 public read for other modules: whether this patient is marked as having died (V1241). Runs on the caller's scoped connection inside its
 * transaction (FORCE RLS applies). New visits, arrivals, bookings and orders are refused while the mark is in force; late entries on existing visits are not.
 */
public final class DeathMarks {
 private DeathMarks(){}
 /** The refusal code of every service that respects the mark. */
 public static final String REFUSAL="patient_deceased";
 /**
  * SQL condition: the records office took a death mark of this patient back at or after that death. {@code o} is the alias of a row with tenant_id and
  * patient_id, {@code at} its column with the time of the death record.
  */
 public static String correctedSince(String o,String at){
  return "EXISTS (SELECT 1 FROM patient_death_marks k WHERE k.tenant_id="+o+".tenant_id AND k.patient_id="+o+".patient_id AND k.state='CORRECTED' AND k.recorded_at>="+o+"."+at+")";
 }
 /** SQL value: the time of the death that is in force for the patient of {@code o} (a row with tenant_id and patient_id); null when none is, or when it was taken back. */
 public static String diedAt(String o){
  return "(SELECT CASE WHEN m.state='DECEASED' THEN m.occurred_at END FROM patient_death_marks m WHERE m.tenant_id="+o+".tenant_id AND m.patient_id="+o+".patient_id ORDER BY m.revision DESC LIMIT 1)";
 }
 /** True while the patient is marked as having died. The caller's transaction must already be scoped to the tenant. */
 public static boolean deceased(Connection c,UUID tenant,UUID patient)throws SQLException{
  try(PreparedStatement s=c.prepareStatement("SELECT patient_is_deceased(?,?)")){
   s.setQueryTimeout(5);s.setObject(1,tenant);s.setObject(2,patient);
   try(ResultSet r=s.executeQuery()){return r.next()&&r.getBoolean(1);}
  }
 }
}
