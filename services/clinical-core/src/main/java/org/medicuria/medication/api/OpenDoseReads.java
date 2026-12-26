package org.medicuria.medication.api;

import java.sql.*;
import java.util.*;

/**
 * M08 public read for the nurse handover (M10): the doses of one stay that may still be given. Which of them are already recorded is M09's to say
 * ({@code doseadministration.api.RecordedDoseReads}).
 * Identifiers only. Runs on the caller's scoped connection (FORCE RLS applies). Display only; it never decides whether a dose may be given.
 */
public final class OpenDoseReads {
 private OpenDoseReads(){}
 /** The most doses of one stay that are looked at. */
 private static final int MOST=2000;
 /** The newest times when there are more than {@link #MOST}, given soonest first. Doses of an order that is stopped, and doses given a new time by the doctor, are not listed. */
 public static List<UUID> ofStay(Connection c,UUID tenant,UUID facility,UUID encounter,UUID patient) throws SQLException {
  List<UUID> out=new ArrayList<>();
  try(PreparedStatement s=c.prepareStatement("SELECT d.dose_id FROM medication_order_doses d JOIN medication_orders o ON o.tenant_id=d.tenant_id AND o.order_id=d.order_id"
   +" WHERE d.tenant_id=? AND d.facility_id=? AND o.encounter_id=? AND d.patient_id=? AND o.status IN ('AUTHORIZED','HELD') AND NOT patient_is_deceased(o.tenant_id,o.patient_id)"
   +" AND NOT EXISTS (SELECT 1 FROM medication_order_dose_replacements x WHERE x.tenant_id=d.tenant_id AND x.missed_dose_id=d.dose_id)"
   +" ORDER BY d.scheduled_at DESC,d.dose_id DESC LIMIT ?")){
   s.setQueryTimeout(5);s.setObject(1,tenant);s.setObject(2,facility);s.setObject(3,encounter);s.setObject(4,patient);s.setInt(5,MOST);
   try(ResultSet r=s.executeQuery()){while(r.next())out.add(r.getObject(1,UUID.class));}
  }
  Collections.reverse(out);
  return out;
 }
}
