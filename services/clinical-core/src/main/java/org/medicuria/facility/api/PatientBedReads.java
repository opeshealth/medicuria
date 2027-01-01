package org.medicuria.facility.api;

import java.sql.*;
import java.util.*;

/**
 * M04 public read for other modules: the ward and bed each patient is in now (drawn on the nurse's medication round as "Ward and bed").
 * Runs on the caller's scoped connection (FORCE RLS applies) and also filters tenant and facility explicitly. The caller passes only
 * patients it may already see. A patient with no open bed is absent from the answer.
 */
public final class PatientBedReads {
 private PatientBedReads(){}
 public record Place(String ward,String bed){}
 /** The ward a patient is in now, by its code and its name. */
 public record Ward(String code,String name){}
 /** The ward of the bed one patient is in now, or null when the patient is in no bed. The stock of that ward's department is lowered by a dose given there. */
 public static Ward ward(Connection c,UUID tenant,UUID facility,UUID patient)throws SQLException{
  try(PreparedStatement p=c.prepareStatement("SELECT w.ward_code,w.ward_name FROM bed_assignments a"
   +" JOIN ward_beds b ON b.tenant_id=a.tenant_id AND b.facility_id=a.facility_id AND b.bed_id=a.bed_id"
   +" JOIN ward_units w ON w.tenant_id=b.tenant_id AND w.facility_id=b.facility_id AND w.ward_id=b.ward_id"
   +" WHERE a.tenant_id=? AND a.facility_id=? AND a.patient_id=? AND a.released_at IS NULL ORDER BY a.assigned_at DESC LIMIT 1")){
   p.setQueryTimeout(5);p.setObject(1,tenant);p.setObject(2,facility);p.setObject(3,patient);
   try(ResultSet r=p.executeQuery()){return r.next()?new Ward(r.getString(1),r.getString(2)):null;}
  }
 }
 public static Map<UUID,Place> current(Connection c,UUID tenant,UUID facility,Collection<UUID> patients)throws SQLException{
  Map<UUID,Place> out=new HashMap<>();
  if(patients.isEmpty())return out;
  try(PreparedStatement p=c.prepareStatement("SELECT DISTINCT ON (a.patient_id) a.patient_id,w.ward_name,b.bed_code FROM bed_assignments a"
   +" JOIN ward_beds b ON b.tenant_id=a.tenant_id AND b.facility_id=a.facility_id AND b.bed_id=a.bed_id"
   +" JOIN ward_units w ON w.tenant_id=b.tenant_id AND w.facility_id=b.facility_id AND w.ward_id=b.ward_id"
   +" WHERE a.tenant_id=? AND a.facility_id=? AND a.patient_id=ANY(?) AND a.released_at IS NULL ORDER BY a.patient_id,a.assigned_at DESC")){
   p.setQueryTimeout(5);p.setObject(1,tenant);p.setObject(2,facility);p.setArray(3,c.createArrayOf("uuid",patients.toArray()));
   try(ResultSet r=p.executeQuery()){while(r.next())out.put(r.getObject(1,UUID.class),new Place(r.getString(2),r.getString(3)));}
  }
  return out;
 }
}
