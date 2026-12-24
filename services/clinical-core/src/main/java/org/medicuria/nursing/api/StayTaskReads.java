package org.medicuria.nursing.api;

import java.sql.*;
import java.time.Instant;
import java.util.*;

/** M10 public read for other modules: the nursing tasks of one patient that are not done yet. Runs on the caller's scoped connection (FORCE RLS applies). */
public final class StayTaskReads {
 private StayTaskReads(){}
 public record OpenTask(UUID taskId,UUID encounterId,String description,Instant dueAt){}
 /** Tasks of a department have no patient and are never here. The soonest due first. */
 public static List<OpenTask> openFor(Connection c,UUID tenant,UUID facility,UUID patient,int limit)throws SQLException{
  try(PreparedStatement p=c.prepareStatement("SELECT task_id,encounter_id,description,due_at FROM nursing_tasks WHERE tenant_id=? AND facility_id=? AND patient_id=?"
   +" AND department_id IS NULL AND status IN ('PLANNED','ASSIGNED') ORDER BY due_at,task_id LIMIT ?")){
   p.setQueryTimeout(10);p.setObject(1,tenant);p.setObject(2,facility);p.setObject(3,patient);p.setInt(4,limit);
   List<OpenTask> out=new ArrayList<>();
   try(ResultSet r=p.executeQuery()){while(r.next())out.add(new OpenTask(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getString(3),r.getTimestamp(4).toInstant()));}
   return out;
  }
 }
 /** The version a cancellation must name. */
 public static Optional<Long> version(Connection c,UUID tenant,UUID facility,UUID task)throws SQLException{
  try(PreparedStatement p=c.prepareStatement("SELECT version FROM nursing_tasks WHERE tenant_id=? AND facility_id=? AND task_id=?")){
   p.setQueryTimeout(5);p.setObject(1,tenant);p.setObject(2,facility);p.setObject(3,task);
   try(ResultSet r=p.executeQuery()){return r.next()?Optional.of(r.getLong(1)):Optional.empty();}
  }
 }
}
