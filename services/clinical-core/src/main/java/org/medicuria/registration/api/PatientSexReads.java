package org.medicuria.registration.api;

import java.sql.*;
import java.util.Optional;
import java.util.UUID;

/**
 * M01 public read for other modules: the recorded administrative sex of one patient (MALE or FEMALE; empty when the
 * patient has no demographics row, and a null value when the sex is not yet recorded). Runs on the caller's scoped
 * connection inside its transaction (FORCE RLS applies).
 */
public final class PatientSexReads {
 private PatientSexReads(){}
 /** The demographics row's sex; administrativeSex is null when not yet recorded. */
 public record Demographics(String administrativeSex){}
 /** Empty when the patient has no demographics row. */
 public static Optional<Demographics> administrativeSex(Connection c,UUID patient) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT administrative_sex FROM patient_registration_demographics WHERE patient_id=?")){
   s.setQueryTimeout(5);s.setObject(1,patient);
   try(ResultSet r=s.executeQuery()){return r.next()?Optional.of(new Demographics(r.getString(1))):Optional.empty();}
  }
 }
}
