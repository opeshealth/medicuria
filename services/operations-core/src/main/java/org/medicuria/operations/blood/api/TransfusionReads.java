package org.medicuria.operations.blood.api;

import java.sql.Timestamp;
import java.util.List;
import java.util.UUID;
import org.medicuria.operations.api.BillableEvents;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * M15 published read: one row per unit of blood kept for a patient, coded by the blood product. The reference is the reservation, from the moment the unit
 * is reserved until it is started, released or returned. Call inside the caller's scoped transaction (FORCE RLS).
 */
public final class TransfusionReads {
 private TransfusionReads(){}
 private static final String UNIT="u.product_code AS code,'Transfusion '||u.product_code AS label,r.patient_ref AS patient,",
  JOINED="JOIN medicuria_operations.blood_units u ON u.cell_id=r.cell_id AND u.facility_id=r.facility_id AND u.unit_id=r.unit_id WHERE r.cell_id=? AND r.facility_id=? AND ";
 private static final String RESERVED="SELECT r.reservation_id AS ref,"+UNIT+"r.reserved_at AS at,NULL::uuid AS was FROM medicuria_operations.blood_reservations r "+JOINED+"r.status IN('ACTIVE','ISSUED') AND r.reserved_at>?";
 private static final String NOT_USED="SELECT r.reservation_id AS ref,"+UNIT+"r.updated_at AS at,NULL::uuid AS was FROM medicuria_operations.blood_reservations r "+JOINED+"r.status IN('RELEASED','RETURNED') AND r.updated_at>?";
 // Before V1336 a unit was charged by its start event: "was".
 private static final String STARTED="SELECT r.reservation_id AS ref,"+UNIT+"e.recorded_at AS at,e.event_id AS was FROM medicuria_operations.blood_reservations r "+
   "JOIN medicuria_operations.blood_transfusion_events e ON e.cell_id=r.cell_id AND e.facility_id=r.facility_id AND e.reservation_id=r.reservation_id "+JOINED+"e.kind='START' AND e.recorded_at>?";
 /** Recorded after this time, oldest first, at most {@code limit}. */
 public static List<BillableEvents.Event> reserved(JdbcTemplate jdbc,UUID cell,UUID facility,Timestamp after,int limit){return BillableEvents.read(jdbc,RESERVED,cell,facility,after,limit);}
 public static List<BillableEvents.Event> notUsed(JdbcTemplate jdbc,UUID cell,UUID facility,Timestamp after,int limit){return BillableEvents.read(jdbc,NOT_USED,cell,facility,after,limit);}
 public static List<BillableEvents.Event> started(JdbcTemplate jdbc,UUID cell,UUID facility,Timestamp after,int limit){return BillableEvents.read(jdbc,STARTED,cell,facility,after,limit);}
}
