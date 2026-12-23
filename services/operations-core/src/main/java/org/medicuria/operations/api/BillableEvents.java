package org.medicuria.operations.api;

import java.sql.Timestamp;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Services a module recorded that billing (M19) may charge. Each module reads only its own tables and publishes the rows in this shape, oldest first.
 * Call inside the caller's scoped transaction (FORCE RLS on cell and facility).
 */
@FunctionalInterface
public interface BillableEvents {
 /** One service: its reference (charged once), the code it is priced by, a label, the patient, when it was recorded, and the reference it was charged under by an earlier release (null: the same). */
 record Event(UUID ref,String code,String label,UUID patient,Timestamp at,UUID was){}
 /** The events recorded after this time, at most {@code limit} of them. */
 List<Event> after(JdbcTemplate jdbc,UUID cell,UUID facility,Timestamp after,int limit);
 /** Runs a module's query. It selects ref, code, label, patient, at and was; its parameters are cell, facility and after. */
 static List<Event> read(JdbcTemplate jdbc,String sql,UUID cell,UUID facility,Timestamp after,int limit){
  return jdbc.query("SELECT * FROM ("+sql+") q ORDER BY q.at,q.ref LIMIT "+limit,
   (r,i)->new Event(r.getObject("ref",UUID.class),r.getString("code"),r.getString("label"),r.getObject("patient",UUID.class),r.getTimestamp("at"),r.getObject("was",UUID.class)),cell,facility,after);
 }
}
