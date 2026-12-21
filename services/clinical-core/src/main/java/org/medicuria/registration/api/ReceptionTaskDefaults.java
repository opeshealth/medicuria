package org.medicuria.registration.api;

import java.sql.*;
import java.util.Optional;
import java.util.UUID;

/**
 * M01 public read for other modules: the department (ward) and the task kind the hospital named for reception, the facility settings
 * {@code m01.reception.defaultTaskWard} and {@code m01.reception.defaultTaskKind} (V1156). Runs on the caller's scoped connection inside
 * its transaction (FORCE RLS limits it to the caller's facility).
 */
public final class ReceptionTaskDefaults {
 private ReceptionTaskDefaults(){}
 /** Reception's own department and the category code of its tasks. */
 public record Department(UUID ward,String kind){
  /** True for a task of this department and this kind. */
  public boolean holds(UUID taskWard,String taskKind){return ward.equals(taskWard)&&kind.equals(taskKind);}
 }
 /** Empty until the hospital has named both (the installation default names neither). */
 public static Optional<Department> department(Connection c) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT default_task_ward,default_task_kind FROM patient_reception_settings ORDER BY version DESC LIMIT 1")){
   s.setQueryTimeout(5);
   try(ResultSet r=s.executeQuery()){
    if(!r.next())return Optional.empty();
    String ward=r.getString(1),kind=r.getString(2);
    return ward==null||ward.isBlank()||kind==null||kind.isBlank()?Optional.empty():Optional.of(new Department(UUID.fromString(ward),kind));
   }
  }
 }
}
