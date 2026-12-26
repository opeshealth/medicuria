package org.medicuria.registration.api;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * M01 public read for other modules: the hospital patient number (V1380, for example SPH-0000123), the number on the patient's card, wristband, papers
 * and lists. Read on the caller's connection, so row-level security decides: a patient the caller's facility does not hold has no entry, and the caller
 * shows no number rather than another reference. One read answers a whole list.
 */
public final class PatientRecordNumbers {
 private PatientRecordNumbers(){}
 /** Number by patient, for the patients of one answer. */
 public static Map<UUID,String> of(Connection c,Collection<UUID> patients) throws SQLException {
  Map<UUID,String> out=new HashMap<>();
  Object[] ids=patients.stream().filter(java.util.Objects::nonNull).distinct().toArray();
  if(ids.length==0)return out;
  try(PreparedStatement s=c.prepareStatement("SELECT patient_id,patient_number FROM patient_hospital_numbers WHERE patient_id=ANY(?)")){
   s.setQueryTimeout(5);s.setArray(1,c.createArrayOf("uuid",ids));
   try(ResultSet r=s.executeQuery()){while(r.next())out.put(r.getObject(1,UUID.class),r.getString(2));}
  }
  return out;
 }
 /** The patient with exactly this hospital number, or null when the caller's facility holds none. */
 public static UUID patientOf(Connection c,String number) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT patient_id FROM patient_hospital_numbers WHERE patient_number=?")){
   s.setQueryTimeout(5);s.setString(1,number);
   try(ResultSet r=s.executeQuery()){return r.next()?r.getObject(1,UUID.class):null;}
  }
 }
 /** The number of one patient, or null when this facility does not hold the patient. */
 public static String of(Connection c,UUID patient) throws SQLException {
  return patient==null?null:of(c,List.of(patient)).get(patient);
 }
}
