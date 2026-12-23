package org.medicuria.operations.api;

import java.sql.Timestamp;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;

/** OPS-ROOT (M25) published read: ambulance trips that ended with their patient handed over. A trip without a registered patient is left out. Call inside the caller's scoped transaction (FORCE RLS). */
public final class AmbulanceTripReads {
 private AmbulanceTripReads(){}
 private static final String SQL="SELECT c.id AS ref,'TRIP' AS code,'Ambulance trip' AS label,c.patient_ref AS patient,min(t.occurred_at) AS at FROM medicuria_operations.transport_register_steps t "+
   "JOIN medicuria_operations.transport_register_cases c ON c.cell_id=t.cell_id AND c.facility_id=t.facility_id AND c.id=t.case_id "+
   "WHERE t.cell_id=? AND t.facility_id=? AND t.screen='trips' AND t.to_status='DONE' AND c.patient_ref IS NOT NULL AND t.occurred_at>? GROUP BY c.id,c.patient_ref";
 /** Recorded after this time, oldest first, at most {@code limit}. */
 public static List<BillableEvents.Event> completed(JdbcTemplate jdbc,UUID cell,UUID facility,Timestamp after,int limit){
  return BillableEvents.read(jdbc,SQL,cell,facility,after,limit);
 }
}
