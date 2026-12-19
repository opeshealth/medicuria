package org.medicuria.doseadministration.api;

import java.sql.*;
import java.time.Instant;
import java.util.*;

/**
 * M09 public surface for the effect check after a dose (V601, table medication_dose_effect_checks, owned by M09 dose
 * administration). Nursing (M10) records and lists checks through these statements on its own scoped connection, inside
 * its own transaction (FORCE RLS applies; the database trigger and FK keep each check linked to an ADMINISTERED dose of
 * the same patient). The rows are append-only.
 */
public final class DoseEffectChecks {
 private DoseEffectChecks(){}
 /** A check already recorded under a command id (idempotent replay). */
 public record Prior(UUID effectCheckId,UUID doseId,String effectCode,String note){}
 /** The patient and outcome of one dose record. */
 public record Dose(UUID patientId,String outcome){}
 /** One recorded check, oldest first in {@link #list}. checkedAt is ISO-8601. */
 public record Check(String effectCheckId,String effectCode,String note,String checkedBy,String checkedAt){}

 public static Optional<Prior> byCommand(Connection c,UUID command) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT effect_check_id,dose_id,effect_code,note FROM medication_dose_effect_checks WHERE command_id=?")){
   s.setQueryTimeout(5);s.setObject(1,command);
   try(ResultSet r=s.executeQuery()){
    return r.next()?Optional.of(new Prior(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getString(3),r.getString(4))):Optional.empty();
   }
  }
 }
 public static Optional<Dose> dose(Connection c,UUID doseId) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT patient_id,outcome FROM medication_dose_records WHERE dose_id=?")){
   s.setQueryTimeout(5);s.setObject(1,doseId);
   try(ResultSet r=s.executeQuery()){return r.next()?Optional.of(new Dose(r.getObject(1,UUID.class),r.getString(2))):Optional.empty();}
  }
 }
 public static void insert(Connection c,UUID tenant,UUID facility,UUID id,UUID command,UUID doseId,UUID patient,String effect,String note,
   Object checkedBy,Instant checkedAt,String authorizationRef) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("INSERT INTO medication_dose_effect_checks (tenant_id,facility_id,effect_check_id,command_id,dose_id,patient_id,effect_code,note,checked_by,checked_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?)")){
   s.setQueryTimeout(5);
   s.setObject(1,tenant);s.setObject(2,facility);s.setObject(3,id);s.setObject(4,command);s.setObject(5,doseId);s.setObject(6,patient);
   s.setObject(7,effect);s.setObject(8,note);s.setObject(9,checkedBy);s.setTimestamp(10,Timestamp.from(checkedAt));s.setObject(11,authorizationRef);
   s.executeUpdate();
  }
 }
 public static List<Check> list(Connection c,UUID doseId) throws SQLException {
  List<Check> out=new ArrayList<>();
  try(PreparedStatement s=c.prepareStatement("SELECT effect_check_id,effect_code,note,checked_by,checked_at FROM medication_dose_effect_checks WHERE dose_id=? ORDER BY checked_at,effect_check_id LIMIT 100")){
   s.setQueryTimeout(5);s.setObject(1,doseId);
   try(ResultSet r=s.executeQuery()){while(r.next()){
    Timestamp t=r.getTimestamp(5);
    out.add(new Check(r.getString(1),r.getString(2),r.getString(3),r.getString(4),t==null?null:t.toInstant().toString()));
   }}
  }
  return out;
 }
}
