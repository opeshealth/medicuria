package org.medicuria.operations.blood.api;

import java.sql.Timestamp;
import java.util.List;
import java.util.UUID;
import org.medicuria.operations.api.BillableEvents;
import org.springframework.jdbc.core.JdbcTemplate;

/** M15 published read: one row per unit of blood started, coded by the blood product. Call inside the caller's scoped transaction (FORCE RLS). */
public final class TransfusionReads {
 private TransfusionReads(){}
 private static final String SQL="SELECT e.event_id AS ref,u.product_code AS code,'Transfusion '||u.product_code AS label,r.patient_ref AS patient,e.recorded_at AS at FROM medicuria_operations.blood_transfusion_events e "+
   "JOIN medicuria_operations.blood_reservations r ON r.cell_id=e.cell_id AND r.facility_id=e.facility_id AND r.reservation_id=e.reservation_id "+
   "JOIN medicuria_operations.blood_units u ON u.cell_id=e.cell_id AND u.facility_id=e.facility_id AND u.unit_id=e.unit_id WHERE e.cell_id=? AND e.facility_id=? AND e.kind='START' AND e.recorded_at>?";
 /** Recorded after this time, oldest first, at most {@code limit}. */
 public static List<BillableEvents.Event> started(JdbcTemplate jdbc,UUID cell,UUID facility,Timestamp after,int limit){
  return BillableEvents.read(jdbc,SQL,cell,facility,after,limit);
 }
}
