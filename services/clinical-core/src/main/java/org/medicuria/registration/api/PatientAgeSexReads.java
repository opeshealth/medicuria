package org.medicuria.registration.api;

import java.sql.*;
import java.time.LocalDate;
import java.util.UUID;

/**
 * M01 public read for other modules: the recorded sex and birth information of one patient, for a rule that depends on them (for example a laboratory
 * normal range by sex and age). Runs on the caller's scoped connection inside its transaction (FORCE RLS applies). What is not recorded is null, never guessed.
 */
public final class PatientAgeSexReads {
 private PatientAgeSexReads(){}
 /** {@code estimatedAgeYears} is the age somebody estimated on {@code recordedOn}, used only when there is no date of birth. */
 public record Basis(String sex,LocalDate dateOfBirth,Integer estimatedAgeYears,LocalDate recordedOn){
  public static final Basis UNKNOWN=new Basis(null,null,null,null);
  /** Whole days since birth on that day; null when neither a birth date nor an estimated age is recorded. An estimated age counts from its record day. */
  public Integer ageInDays(LocalDate on){
   LocalDate born=dateOfBirth!=null?dateOfBirth:estimatedAgeYears!=null&&recordedOn!=null?recordedOn.minusYears(estimatedAgeYears):null;
   if(born==null||born.isAfter(on))return null;
   return (int)java.time.temporal.ChronoUnit.DAYS.between(born,on);
  }
 }
 /** The recorded sex, birth date or estimated age, and the day it was recorded. {@code UNKNOWN} when the patient cannot be read. */
 public static Basis of(Connection c,UUID patient) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT administrative_sex,date_of_birth,estimated_age_years,recorded_at::date FROM patient_registration_demographics WHERE patient_id=?")){
   s.setQueryTimeout(5);s.setObject(1,patient);
   try(ResultSet r=s.executeQuery()){
    if(!r.next())return Basis.UNKNOWN;
    return new Basis(r.getString(1),r.getObject(2,LocalDate.class),(Integer)r.getObject(3),r.getObject(4,LocalDate.class));
   }
  }
 }
}
