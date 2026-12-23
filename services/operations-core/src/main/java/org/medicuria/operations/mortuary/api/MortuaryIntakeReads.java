package org.medicuria.operations.mortuary.api;

import java.sql.Timestamp;
import java.util.List;
import java.util.UUID;
import org.medicuria.operations.api.BillableEvents;
import org.springframework.jdbc.core.JdbcTemplate;

/** M27 published read: the mortuary's own intakes, one per person received; the reference is the person. Call inside the caller's scoped transaction (FORCE RLS). */
public final class MortuaryIntakeReads {
 private MortuaryIntakeReads(){}
 private static final String SQL="SELECT m.decedent_ref AS ref,'ADMISSION' AS code,'Mortuary admission' AS label,m.decedent_ref AS patient,m.received_at AS at,NULL::uuid AS was FROM medicuria_operations.mortuary_cases m WHERE m.cell_id=? AND m.facility_id=? AND m.received_at>?";
 /** Recorded after this time, oldest first, at most {@code limit}. */
 public static List<BillableEvents.Event> received(JdbcTemplate jdbc,UUID cell,UUID facility,Timestamp after,int limit){
  return BillableEvents.read(jdbc,SQL,cell,facility,after,limit);
 }
}
